"""CloudSentinel CONTAINMENT - decay, thresholds, auto-unblock, cross-session with Redis state."""
from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import time
from collections import defaultdict
from typing import Any, ClassVar

import redis.asyncio as aioredis

from . import geoip, mitre
from .eventgrid import publish_block

# Optional integrations (graceful if not configured)
try:
    from .misp_feed import get_misp_feed as _get_misp
    _MISP_AVAILABLE = True
except Exception:
    _MISP_AVAILABLE = False
    def _get_misp(): return None

try:
    from .abuseipdb import get_abuseipdb as _get_abuseipdb
    _ABUSEIPDB_AVAILABLE = True
except Exception:
    _ABUSEIPDB_AVAILABLE = False
    def _get_abuseipdb(): return None

logger = logging.getLogger("cloudsentinel.containment")

GEO_THREAT_SCORES: ClassVar[dict[str, int]] = {
    "RU":10,"CN":10,"IR":10,"KP":15,"VN":5,"BR":5,"IN":3,"NG":8,"PK":5,"UA":5,"RO":5,"BG":5,"ID":3,"TH":3,"TR":5,"EG":5,"MX":3,"PH":3,
}
COUNTRY_THRESHOLDS: ClassVar[dict[str, int]] = {"CN":40,"RU":40,"IR":40,"KP":30,"NG":50,"VN":60}

NEW_BLOCK_ACTIONS: frozenset[str] = frozenset(
    {"iptables_block", "eventgrid_published", "event_published"}
)
ENFORCED_BLOCK_ACTIONS: frozenset[str] = NEW_BLOCK_ACTIONS | {"already_blocked"}

# Risk reflects evidence diversity, not repetition. Each technique contributes
# once per session; a single event is capped so 100 requires multiple stages.
TECHNIQUE_WEIGHTS: dict[str, int] = {
    "T1082": 5, "T1083": 5, "T1033": 5, "T1046": 8,
    "T1059.004": 15, "T1059.001": 12, "T1059.003": 12,
    "T1105": 15,
    "T1222": 10, "T1562": 12,
    "T1110": 15,
    "T1078": 18,
    "T1021.004": 10, "T1090": 10,
    "T1003": 25, "T1555": 22,
    "T1098": 30,
    "T1505.003": 25, "T1543.002": 20,
    "T1496": 25, "T1486": 30,
    "T1571": 5, "T1204": 10,
}
CRITICAL_TECHNIQUES: frozenset[str] = frozenset(
    {"T1098", "T1486", "T1003", "T1496", "T1505.003"}
)
EVENT_SCORE_CAP = 40
CRITICAL_EVENT_FLOOR = 30
AUTH_SCORE_CAP = 60


def _technique_weight(tech_id: str) -> int:
    return TECHNIQUE_WEIGHTS.get(tech_id, 5)

class CONTAINMENTEngine:
    def __init__(
        self,
        risk_threshold=70,
        trigger="risk",
        firewall_enabled=True,
        firewall_dry_run=True,
        firewall_path="/sbin/iptables",
        block_ttl=86400,
        decay_rate=1.0,
        allowlist: list[str] | None = None,
        active_profile: str = "local",
        mttb_target_ms: int = 100,
        eventgrid_enabled: bool = False,
        eventgrid_endpoint: str = "",
        eventgrid_key: str = "",
        redis_settings: Any = None,
    ):
        self.risk_threshold=risk_threshold; self.trigger=trigger; self.firewall_enabled=firewall_enabled
        self.firewall_dry_run=firewall_dry_run; self.firewall_path=firewall_path
        self.block_ttl=block_ttl; self.decay_rate=decay_rate
        self.active_profile=active_profile; self.mttb_target_ms=mttb_target_ms
        self.eventgrid_enabled=eventgrid_enabled
        self.eventgrid_endpoint=eventgrid_endpoint
        self.eventgrid_key=eventgrid_key
        self._allowlist_raw=allowlist or ["127.0.0.1","10.0.0.0/8","172.16.0.0/12","192.168.0.0/16"]
        self._allowlist_networks=self._parse_allowlist(self._allowlist_raw)
        
        self.redis_settings = redis_settings
        self._redis: aioredis.Redis | None = None
        self._block_timings: list[float]=[]
        
        # Memory fallback if Redis not provided (bounded; cleanup on each eval)
        self._MAX_MEM_ENTRIES = 10000
        self._mem_session_scores: dict[str,int]={}
        self._mem_session_failed_auth: dict[str,int]={}
        self._mem_session_techniques: dict[str,set[str]]={}
        self._mem_blocked_ips: set[str]=set()
        self._mem_last_activity: dict[str,float]={}
        self._mem_ip_sessions: dict[str,set[str]]=defaultdict(set)
        self._mem_ip_total_risk: dict[str,int]=defaultdict(int)
        self._mem_ip_techniques: dict[str,set[str]]=defaultdict(set)
        self._mem_ip_first_seen: dict[str,float]={}
        self._mem_ip_last_seen: dict[str,float]={}
        self._mem_bonus_seen: set[str]=set()

    async def start(self):
        if self.redis_settings:
            try:
                self._redis = aioredis.from_url(
                    self.redis_settings.url, encoding="utf-8", decode_responses=True
                )
                await self._redis.ping()
                logger.info("CONTAINMENTEngine connected to Redis")
            except Exception as exc:
                logger.warning("CONTAINMENTEngine failed to connect to Redis: %s", exc)
                self._redis = None

    async def stop(self):
        if self._redis:
            await self._redis.aclose()

    @staticmethod
    def _parse_allowlist(values: list[str]) -> list[ipaddress._BaseNetwork]:
        networks=[]
        for value in values:
            try:
                networks.append(ipaddress.ip_network(str(value).strip(), strict=False))
            except ValueError:
                logger.warning("Invalid CONTAINMENT allowlist entry ignored: %s", value)
        return networks

    def is_allowlisted(self, ip: str) -> bool:
        try:
            addr=ipaddress.ip_address(ip)
        except ValueError:
            return False
        return any(addr in network for network in self._allowlist_networks)

    @property
    def mttb(self):
        if not self._block_timings: return 0.0
        return sum(self._block_timings)/len(self._block_timings)
    
    @property
    def mttb_ms(self): return self.mttb*1000

    async def _get_score(self, session_id: str) -> int:
        if self._redis:
            val = await self._redis.get(f"containment:session:{session_id}:score")
            return int(val) if val else 0
        return self._mem_session_scores.get(session_id, 0)

    async def _set_score(self, session_id: str, score: int):
        if self._redis:
            await self._redis.set(f"containment:session:{session_id}:score", score, ex=self.block_ttl)
        else:
            self._mem_session_scores[session_id] = score

    async def _get_techniques(self, session_id: str) -> set[str]:
        if self._redis:
            val = await self._redis.smembers(f"containment:session:{session_id}:techniques")
            return set(val) if val else set()
        return self._mem_session_techniques.get(session_id, set())

    async def _add_techniques(self, session_id: str, techniques: set[str]):
        if not techniques: return
        if self._redis:
            await self._redis.sadd(f"containment:session:{session_id}:techniques", *techniques)
            await self._redis.expire(f"containment:session:{session_id}:techniques", self.block_ttl)
        else:
            s = self._mem_session_techniques.setdefault(session_id, set())
            s.update(techniques)

    async def _get_last_activity(self, session_id: str) -> float:
        if self._redis:
            val = await self._redis.get(f"containment:session:{session_id}:last_activity")
            return float(val) if val else 0.0
        return self._mem_last_activity.get(session_id, 0.0)

    async def _set_last_activity(self, session_id: str, ts: float):
        if self._redis:
            await self._redis.set(f"containment:session:{session_id}:last_activity", ts, ex=self.block_ttl)
        else:
            self._mem_last_activity[session_id] = ts

    async def _get_failed_auth(self, session_id: str) -> int:
        if self._redis:
            val = await self._redis.get(f"containment:session:{session_id}:failed_auth")
            return int(val) if val else 0
        return self._mem_session_failed_auth.get(session_id, 0)

    async def _incr_failed_auth(self, session_id: str) -> int:
        if self._redis:
            val = await self._redis.incr(f"containment:session:{session_id}:failed_auth")
            await self._redis.expire(f"containment:session:{session_id}:failed_auth", self.block_ttl)
            return int(val)
        self._mem_session_failed_auth[session_id] = self._mem_session_failed_auth.get(session_id, 0) + 1
        return self._mem_session_failed_auth[session_id]

    async def _clear_failed_auth(self, session_id: str):
        if self._redis:
            await self._redis.delete(f"containment:session:{session_id}:failed_auth")
        else:
            self._mem_session_failed_auth.pop(session_id, None)

    async def _is_blocked(self, ip: str) -> bool:
        if self._redis:
            return bool(await self._redis.exists(f"containment:block:{ip}"))
        return ip in self._mem_blocked_ips

    async def _mark_blocked(self, ip: str):
        if self._redis:
            await self._redis.set(f"containment:block:{ip}", "1", ex=self.block_ttl)
        else:
            self._mem_blocked_ips.add(ip)

    def _update_ip_profile(
        self,
        ip: str,
        session_id: str,
        event_score: int,
        techniques: set[str],
        timestamp: float,
    ) -> None:
        if not ip:
            return
        if ip not in self._mem_ip_first_seen:
            self._mem_ip_first_seen[ip] = timestamp
        self._mem_ip_last_seen[ip] = timestamp
        sessions = self._mem_ip_sessions[ip]
        sessions.add(session_id)
        self._mem_ip_total_risk[ip] = min(
            100, self._mem_ip_total_risk[ip] + max(event_score, 0)
        )
        self._mem_ip_techniques[ip].update(techniques)

    def _prune_memory(self) -> None:
        if len(self._mem_ip_first_seen) > self._MAX_MEM_ENTRIES:
            keep_ips = set(
                sorted(
                    self._mem_ip_last_seen,
                    key=self._mem_ip_last_seen.get,
                    reverse=True,
                )[: self._MAX_MEM_ENTRIES]
            )
            for ip in list(self._mem_ip_first_seen):
                if ip in keep_ips:
                    continue
                for store in (
                    self._mem_ip_first_seen,
                    self._mem_ip_last_seen,
                    self._mem_ip_sessions,
                    self._mem_ip_total_risk,
                    self._mem_ip_techniques,
                ):
                    store.pop(ip, None)
        if len(self._mem_session_scores) > self._MAX_MEM_ENTRIES:
            keep_sessions = set(
                sorted(
                    self._mem_last_activity,
                    key=self._mem_last_activity.get,
                    reverse=True,
                )[: self._MAX_MEM_ENTRIES]
            )
            for session_id in list(self._mem_session_scores):
                if session_id in keep_sessions:
                    continue
                for store in (
                    self._mem_session_scores,
                    self._mem_session_failed_auth,
                    self._mem_session_techniques,
                    self._mem_last_activity,
                ):
                    store.pop(session_id, None)
                for sessions in self._mem_ip_sessions.values():
                    sessions.discard(session_id)
        for sessions in self._mem_ip_sessions.values():
            if len(sessions) <= self._MAX_MEM_ENTRIES:
                continue
            keep = set(
                sorted(
                    sessions,
                    key=lambda session_id: self._mem_last_activity.get(session_id, 0.0),
                    reverse=True,
                )[: self._MAX_MEM_ENTRIES]
            )
            sessions.intersection_update(keep)

        if len(self._mem_bonus_seen) > self._MAX_MEM_ENTRIES:
            self._mem_bonus_seen.clear()

    def _bonus_once(self, key: str, name: str, points: int) -> int:
        if not key or points <= 0:
            return 0
        marker = f"{key}:{name}"
        if marker in self._mem_bonus_seen:
            return 0
        self._mem_bonus_seen.add(marker)
        return int(points)

    def get_ip_profile(self, ip: str) -> dict[str, Any]:
        """Return in-memory profile used by dashboard and tests."""
        return {
            "ip": ip,
            "active_sessions": len(self._mem_ip_sessions.get(ip, set())),
            "session_ids": sorted(self._mem_ip_sessions.get(ip, set())),
            "cumulative_risk": self._mem_ip_total_risk.get(ip, 0),
            "techniques": sorted(self._mem_ip_techniques.get(ip, set())),
            "first_seen": self._mem_ip_first_seen.get(ip, 0),
            "last_seen": self._mem_ip_last_seen.get(ip, 0),
            "is_blocked": ip in self._mem_blocked_ips,
        }

    async def process_event(self, session_id, event):
        event = dict(event)
        t_start = time.perf_counter()
        current_score = await self._get_score(session_id)
        techniques = await self._get_techniques(session_id)
        ip = str(event.get("src_ip", ""))
        bonus_key = ip or str(session_id)
        country = str(event.get("country_code", "") or "")
        eventid = event.get("eventid")

        event_techniques: set[str] = set()
        for key in ("cloudsentinel_mitre_techniques", "mitre_techniques"):
            for tech in event.get(key, []) or []:
                tech_id = str(tech).strip()
                if tech_id:
                    event_techniques.add(tech_id)
        new_techniques = event_techniques - techniques
        event_score = 0
        auth_floor = 0
        honeytoken_floor = 0

        # Time-decay: reduce score by decay_rate/sec since last activity
        now = time.monotonic()
        last_act = await self._get_last_activity(session_id)
        if last_act > 0:
            elapsed = now - last_act
            decay = int(elapsed * self.decay_rate)
            if decay > 0 and current_score > 0:
                current_score = max(0, current_score - decay)
                await self._set_score(session_id, current_score)
        await self._set_last_activity(session_id, now)

        # GeoIP is one-time context, not a per-event multiplier.
        geo_bonus = GEO_THREAT_SCORES.get(country, 0)
        if geo_bonus > 0:
            event_score += self._bonus_once(bonus_key, f"geo:{country}", geo_bonus)

        # MISP threat feed enrichment (one-time per IP/session)
        if _MISP_AVAILABLE:
            try:
                misp = _get_misp()
                if misp and misp.is_malicious_ip(ip):
                    event_score += self._bonus_once(bonus_key, "misp", 15)
                    if "T1204" not in techniques:
                        new_techniques.add("T1204")
            except Exception:
                pass

        # AbuseIPDB reputation enrichment (one-time per IP/session)
        if _ABUSEIPDB_AVAILABLE:
            try:
                ab = _get_abuseipdb()
                report = await ab.check(ip)
                ab_bonus = ab.containment_bonus(report)
                if ab_bonus > 0:
                    event_score += self._bonus_once(
                        bonus_key, "abuseipdb", min(10, ab_bonus)
                    )
            except Exception:
                pass

        # Failed logins raise a floor, so brute force alone cannot reach 100.
        if eventid == "cloudsentinel.login.failed":
            failed = await self._incr_failed_auth(session_id)
            if "T1110" not in techniques:
                new_techniques.add("T1110")
            auth_floor = min(AUTH_SCORE_CAP, 10 + failed * 5)
        elif eventid == "cloudsentinel.login.success":
            await self._clear_failed_auth(session_id)
            if "T1078" not in techniques:
                new_techniques.add("T1078")

        # Commands: score each technique once; repeated commands add nothing.
        cmd = str(event.get("input", ""))
        if eventid in ("cloudsentinel.command.input", "cloudsentinel.command.failed"):
            if not event_techniques:
                for tid, _score, _name in mitre.match_command(cmd):
                    event_techniques.add(tid)
                    if tid not in techniques:
                        new_techniques.add(tid)
        if eventid == "cloudsentinel.client.version":
            if "T1021.004" not in techniques:
                new_techniques.add("T1021.004")
            event_score += self._bonus_once(bonus_key, "client_version", 3)

        existing_sessions = self._mem_ip_sessions.get(ip, set())
        if ip and session_id not in existing_sessions and existing_sessions:
            if "T1083" not in techniques:
                new_techniques.add("T1083")
            event_score += self._bonus_once(bonus_key, "cross_session", 3)

        precomputed_score = max(
            int(event.get("cloudsentinel_risk_score", 0) or 0),
            int(event.get("risk_score", 0) or 0),
        )
        if not event_techniques and not new_techniques and precomputed_score > 0:
            event_score += self._bonus_once(
                bonus_key, "precomputed", min(25, precomputed_score)
            )
        if eventid == "cloudsentinel.honeytoken.access" and precomputed_score > 0:
            honeytoken_floor = min(100, precomputed_score)

        event_score += sum(_technique_weight(tid) for tid in new_techniques)
        if any(tid in CRITICAL_TECHNIQUES for tid in new_techniques):
            event_score = max(event_score, CRITICAL_EVENT_FLOOR)
        event_score = max(0, min(EVENT_SCORE_CAP, event_score))

        techniques.update(event_techniques)
        techniques.update(new_techniques)
        current_score = min(
            100,
            max(current_score + event_score, auth_floor, honeytoken_floor),
        )
        await self._set_score(session_id, current_score)
        await self._add_techniques(session_id, techniques)
        self._update_ip_profile(ip, session_id, event_score, techniques, time.time())
        self._prune_memory()

        event["cloudsentinel_risk_score"] = current_score
        event["cloudsentinel_mitre_techniques"] = sorted(techniques)
        event["cloudsentinel_containment_action"] = "none"

        threshold = COUNTRY_THRESHOLDS.get(country, self.risk_threshold)
        persistence_override = "T1098" in techniques and eventid in (
            "cloudsentinel.command.input",
            "cloudsentinel.command.failed",
        )
        critical_override = any(
            tid in CRITICAL_TECHNIQUES for tid in new_techniques
        ) and eventid in (
            "cloudsentinel.command.input",
            "cloudsentinel.command.failed",
            "cloudsentinel.command.output",
        )
        honeytoken_override = eventid == "cloudsentinel.honeytoken.access"

        if self.trigger == "mitre":
            triggered = len(techniques) > 1
        elif self.trigger == "auth_spike":
            triggered = await self._get_failed_auth(session_id) >= 10
        elif self.trigger == "any_input":
            triggered = eventid in (
                "cloudsentinel.command.input",
                "cloudsentinel.command.failed",
            )
        else:
            triggered = current_score >= threshold

        if triggered or persistence_override or critical_override or honeytoken_override:
            block_result = await self._block_ip(event)
            event["cloudsentinel_containment_action"] = block_result
            self._block_timings.append(time.perf_counter() - t_start)

        if eventid == "cloudsentinel.session.closed":
            if self._redis:
                await self._redis.delete(
                    f"containment:session:{session_id}:score",
                    f"containment:session:{session_id}:techniques",
                    f"containment:session:{session_id}:last_activity",
                    f"containment:session:{session_id}:failed_auth",
                )
            else:
                self._mem_session_scores.pop(session_id, None)
                self._mem_session_failed_auth.pop(session_id, None)
                self._mem_session_techniques.pop(session_id, None)
                self._mem_last_activity.pop(session_id, None)
            sessions = self._mem_ip_sessions.get(ip)
            if sessions is not None:
                sessions.discard(session_id)

        return event

    async def _block_ip(self, event):
        ip=str(event.get("src_ip",""))
        detected_at=float(event.get("detected_at") or time.time())
        event["detected_at"]=detected_at
        event["block_started_at"]=time.time()
        event["block_command"]=""
        event["block_stdout"]=""
        event["block_stderr"]=""
        def finish(action: str) -> str:
            event["block_completed_at"]=time.time()
            event["mttb_ms"]=round((event["block_completed_at"]-detected_at)*1000,3)
            return action
            
        if not ip: return finish("skip_no_ip")
        if self.is_allowlisted(ip): return finish("skip_allowlisted_ip")
        if not geoip.is_public_ip(ip): return finish("skip_private_ip")
        
        is_blocked = await self._is_blocked(ip)
        if is_blocked: return finish("already_blocked")

        if not self.firewall_enabled: return finish("detect_only")
        if self.firewall_dry_run:
            logger.warning("CONTAINMENT DRY RUN BLOCK %s (risk=%d)",ip,int(event.get("cloudsentinel_risk_score") or 0))
            return finish("dry_run_block")

        logger.warning("CONTAINMENT PUBLISHING BLOCK EVENT FOR %s (risk=%d)",ip,int(event.get("cloudsentinel_risk_score") or 0))

        if self.eventgrid_enabled and self.eventgrid_endpoint and self.eventgrid_key:
            ok, error = await publish_block(
                endpoint=self.eventgrid_endpoint,
                key=self.eventgrid_key,
                ip=ip,
                ttl=self.block_ttl,
                reason=str(event.get("reason") or event.get("eventid") or "containment"),
                risk_score=int(event.get("cloudsentinel_risk_score") or 0),
                session_id=str(event.get("session") or ""),
            )
            if ok:
                try:
                    await self._mark_blocked(ip)
                except Exception as exc:
                    logger.warning("CONTAINMENT mark-blocked failed: %s", exc)
                if self._redis:
                    payload = json.dumps(
                        {
                            "ip": ip,
                            "action": "block",
                            "ttl": self.block_ttl,
                            "risk_score": event.get("cloudsentinel_risk_score"),
                            "session_id": event.get("session"),
                        }
                    )
                    try:
                        await self._redis.publish("cloudsentinel:containment:blocks", payload)
                        event["block_command"] = "eventgrid.publish + redis.publish"
                    except Exception as exc:
                        logger.warning("CONTAINMENT host-agent fallback publish failed: %s", exc)
                        event["block_command"] = "eventgrid.publish"
                else:
                    event["block_command"] = "eventgrid.publish"
                return finish("eventgrid_published")
            logger.error("Event Grid block publish failed for %s: %s", ip, error)

        try:
            if self._redis:
                # Publish block event for the Host Agent worker to pick up
                payload = json.dumps({
                    "ip": ip,
                    "action": "block",
                    "ttl": self.block_ttl,
                    "risk_score": event.get("cloudsentinel_risk_score"),
                    "session_id": event.get("session")
                })
                await self._redis.publish("cloudsentinel:containment:blocks", payload)
                await self._mark_blocked(ip)
                event["block_command"]="redis.publish cloudsentinel:containment:blocks"
                return finish("event_published")
            # Fallback to local execution if no redis (tests)
            exists=await self._run_firewall(["-C","INPUT","-s",ip,"-j","DROP"],event)
            if exists[0]==0:
                await self._mark_blocked(ip)
                return finish("already_blocked")
            result=await self._run_firewall(["-I","INPUT","1","-s",ip,"-j","DROP"],event)
            if result[0]==0:
                await self._mark_blocked(ip)
                logger.warning("iptables DROP: %s",ip); return finish("iptables_block")
            logger.error("iptables failed: %s",event.get("block_stderr") or "?"); return finish("block_failed")
        except TimeoutError:
            logger.error("iptables timeout: %s",ip); return finish("block_timeout")
        except Exception as exc:
            logger.error("iptables error: %s",exc); return finish("block_error")

    async def _run_firewall(self, args: list[str], event: dict) -> tuple[int, str, str]:
        command=[self.firewall_path,*args]
        event["block_command"]=" ".join(command)
        proc=await asyncio.create_subprocess_exec(*command,stdout=asyncio.subprocess.PIPE,stderr=asyncio.subprocess.PIPE)
        stdout,stderr=await asyncio.wait_for(proc.communicate(),timeout=5.0)
        out=stdout.decode("utf-8","replace") if stdout else ""
        err=stderr.decode("utf-8","replace") if stderr else ""
        event["block_stdout"]=out[:1000]
        event["block_stderr"]=err[:1000]
        return proc.returncode,out,err

    def get_session_stats(self, session_id):
        """Synchronous fallback for tests. Prefer using async Redis methods."""
        return {
            "risk_score": self._mem_session_scores.get(session_id, 0),
            "failed_auth_count": self._mem_session_failed_auth.get(session_id, 0),
            "techniques": list(self._mem_session_techniques.get(session_id, set())),
        }

    def get_attack_chains(self) -> list[dict]:
        """Return cross-session attack chains for the attack graph API."""
        chains: dict[str, dict] = {}
        for ip, sessions in self._mem_ip_sessions.items():
            chains[ip] = {
                "ip": ip,
                "sessions": len(sessions),
                "risk": self._mem_ip_total_risk.get(ip, 0),
                "techniques": list(self._mem_ip_techniques.get(ip, set())),
                "first_seen": self._mem_ip_first_seen.get(ip, 0),
            }
        return sorted(chains.values(), key=lambda c: c["risk"], reverse=True)

