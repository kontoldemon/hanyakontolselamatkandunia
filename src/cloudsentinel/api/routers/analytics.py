"""Stats, attack distribution, attack graph, and anomaly routes."""

from __future__ import annotations

from datetime import datetime, timezone
import time
from typing import Any, Callable

from fastapi import APIRouter, Depends

from ...config import Settings, secret_to_str
from ...pipeline import EventPipeline
from ...vfs import VirtualFileSystem
from .. import queries
from ..block_state import count_active_blocks


def build_analytics_router(
    settings: Settings,
    pipeline: EventPipeline,
    require_auth: Callable[..., Any],
    hot_cache_get: Callable[..., Any],
    hot_cache_set: Callable[..., Any],
    containment: Any,
    attack_distribution_ttl_seconds: int,
    attack_graph_ttl_seconds: int,
    anomaly: Any = None,
) -> APIRouter:
    router = APIRouter()

    @router.get("/stats", dependencies=[Depends(require_auth)])
    async def stats() -> dict[str, Any]:
        data: dict[str, Any] = {
            "pending_events": pipeline.pending_count,
        }
        try:
            from ...metrics import get_metrics

            metrics = get_metrics()
            mttb_value = metrics.mttb_ms or await queries.load_latest_mttb_async(settings)
            blocked_current = await count_active_blocks(
                settings.redis.url,
                len(metrics.blocked_ips),
            )
            data.update(
                {
                    "active_sessions": metrics.active_sessions,
                    "total_connections": metrics.total_connections,
                    "total_auth_failures": metrics.total_auth_failures,
                    "total_auth_successes": metrics.total_auth_successes,
                    "total_commands": metrics.total_commands,
                    "total_blocks": metrics.total_blocks,
                    "total_blocks_iptables": metrics.total_blocks_iptables,
                    "mttb_ms": mttb_value,
                    "blocked_ips_current": blocked_current,
                    "uptime_seconds": time.time() - metrics.start_time,
                }
            )
        except Exception:
            pass
        return data

    @router.get("/attack-distribution", dependencies=[Depends(require_auth)])
    async def attack_distribution() -> list[dict[str, Any]]:
        strict_truth = queries._strict_truth_mode_enabled()
        if strict_truth:
            cached_payload, _ = await hot_cache_get("attack-distribution:strict")
            if isinstance(cached_payload, list):
                return cached_payload
        metrics_data = await queries.load_attack_distribution_async(settings)
        if not strict_truth:
            try:
                from ...metrics import get_metrics

                metrics = get_metrics()
                metrics_data["Brute Force"] = max(
                    int(metrics_data.get("Brute Force", 0)),
                    int(metrics.total_auth_failures),
                )
                metrics_data["Command Injection"] = max(
                    int(metrics_data.get("Command Injection", 0)),
                    int(metrics.total_commands),
                )
            except Exception:
                pass
        payload = [
            {"name": "Brute Force", "value": metrics_data["Brute Force"], "fill": "#ef4444"},
            {
                "name": "Command Injection",
                "value": metrics_data["Command Injection"],
                "fill": "#f97316",
            },
            {"name": "Port Scanning", "value": metrics_data["Port Scanning"], "fill": "#eab308"},
            {"name": "Malware Upload", "value": metrics_data["Malware Upload"], "fill": "#8b5cf6"},
        ]
        if strict_truth:
            await hot_cache_set(
                "attack-distribution:strict",
                payload,
                attack_distribution_ttl_seconds,
            )
        return payload

    @router.get("/attack-graph", dependencies=[Depends(require_auth)])
    async def attack_graph() -> dict[str, Any]:
        strict_truth = queries._strict_truth_mode_enabled()
        if strict_truth:
            cached_payload, _ = await hot_cache_get("attack-graph:strict")
            if isinstance(cached_payload, dict) and isinstance(cached_payload.get("nodes"), list):
                return cached_payload
        nodes: list[dict[str, Any]] = [
            {"id": "honeypot", "type": "honeypot", "label": settings.honeypot.hostname}
        ]
        edges: list[dict[str, Any]] = []
        used_containment = False

        if not strict_truth and containment is not None:
            used_containment = True
            for i, chain in enumerate(containment.get_attack_chains()):
                node_id = f"ip-{i}"
                nodes.append(
                    {
                        "id": node_id,
                        "type": "attacker",
                        "label": chain["ip"],
                        "sessions": chain["sessions"],
                        "risk": chain["risk"],
                        "techniques": chain["techniques"],
                    }
                )
                edges.append(
                    {
                        "id": f"edge-{i}",
                        "source": node_id,
                        "target": "honeypot",
                        "label": f"{chain['sessions']} sessions",
                    }
                )
                for tech in chain.get("techniques", [])[:3]:
                    tech_id = f"tech-{tech}"
                    if not any(node["id"] == tech_id for node in nodes):
                        nodes.append({"id": tech_id, "type": "technique", "label": tech})
                    edges.append(
                        {"id": f"edge-{node_id}-{tech_id}", "source": node_id, "target": tech_id}
                    )
        if len(nodes) <= 1:
            clickhouse_graph = await queries.load_attack_graph_async(settings)
            nodes.extend(clickhouse_graph.get("nodes", []))
            edges.extend(clickhouse_graph.get("edges", []))
        payload = {
            "nodes": nodes,
            "edges": edges,
            "source": "clickhouse" if strict_truth else ("mixed" if used_containment else "clickhouse"),
            "authoritative": strict_truth,
            "sourceBreakdown": {
                "graph": "clickhouse" if strict_truth else ("mixed" if used_containment else "clickhouse")
            },
        }
        if strict_truth:
            await hot_cache_set("attack-graph:strict", payload, attack_graph_ttl_seconds)
        return payload

    @router.get("/anomaly-stats", dependencies=[Depends(require_auth)])
    async def anomaly_stats() -> dict[str, Any]:
        stats = getattr(anomaly, "stats", None)
        if not isinstance(stats, dict):
            return {"available": False}
        return {"available": True, **stats}

    @router.get("/intelligence/report", dependencies=[Depends(require_auth)])
    async def intelligence_report() -> dict[str, Any]:
        generated_at = datetime.now(timezone.utc).isoformat()
        truth = await queries.load_truth_summary_async(settings)
        ch_report = await queries.load_intelligence_report_async(settings)

        # Runtime metrics snapshot
        runtime_metrics: dict[str, Any] = {}
        uptime_seconds = 0.0
        active_block_count = 0
        try:
            from ...metrics import get_metrics

            metrics = get_metrics()
            uptime_seconds = max(0.0, time.time() - metrics.start_time)
            active_block_count = await count_active_blocks(
                settings.redis.url,
                len(metrics.blocked_ips),
            )
            mttb_value = metrics.mttb_ms or await queries.load_latest_mttb_async(settings)
            runtime_metrics = {
                "activeSessions": int(metrics.active_sessions),
                "totalConnections": int(metrics.total_connections),
                "totalAuthFailures": int(metrics.total_auth_failures),
                "totalAuthSuccesses": int(metrics.total_auth_successes),
                "totalCommands": int(metrics.total_commands),
                "totalBlocks": int(metrics.total_blocks),
                "totalBlocksIptables": int(metrics.total_blocks_iptables),
                "blockedIpsCurrent": int(active_block_count),
                "mttbMs": round(float(mttb_value or 0.0), 2),
                "uptimeSeconds": round(uptime_seconds, 1),
            }
        except Exception:
            pass

        # Decoy inventory snapshot
        decoy_items: list[dict[str, Any]] = []
        try:
            from .runtime_config import DECOY_META

            vfs = VirtualFileSystem.for_deception(
                settings.deception.level,
                settings.deception.seed_canary_keys,
            )
            for path, (label, kind, canary) in DECOY_META.items():
                entry = vfs.stat(path)
                if entry is None or entry.get("type") != "file":
                    continue
                decoy_items.append(
                    {
                        "path": path,
                        "label": label,
                        "type": kind,
                        "canary": canary,
                        "size_bytes": int(entry.get("size") or 0),
                    }
                )
        except Exception:
            pass

        # Anomaly engine snapshot
        raw_anomaly = getattr(anomaly, "stats", None)
        anomaly_diag = (
            {"available": True, **raw_anomaly}
            if isinstance(raw_anomaly, dict)
            else {"available": False}
        )

        # CONTAINMENT runtime diagnostics
        containment_diag = {
            "activeProfile": settings.containment.active_profile,
            "trigger": settings.containment.trigger,
            "riskThreshold": settings.containment.risk_threshold,
            "blockTtlSeconds": settings.containment.block_ttl,
            "firewallEnabled": settings.containment.firewall_enabled,
            "firewallDryRun": settings.containment.firewall_dry_run,
            "eventGridEnabled": settings.containment.eventgrid_enabled,
            "eventGridConfigured": bool(settings.containment.eventgrid_topic_endpoint),
            "mttbTargetMs": settings.containment.mttb_target_ms,
            "activeBlockedIpsCount": active_block_count,
            "allowlistCount": len(settings.containment.allowlist),
        }

        # ClickHouse storage diagnostics
        ch_storage = (ch_report or {}).get("storage") or {}
        table_bytes = int(ch_storage.get("tableBytes", 0) or 0)
        clickhouse_diag = {
            "enabled": bool(settings.clickhouse.enabled),
            "healthy": ch_report is not None or truth is not None,
            "host": settings.clickhouse.host,
            "port": settings.clickhouse.port,
            "database": settings.clickhouse.database,
            "table": settings.clickhouse.table,
            "batchSize": settings.clickhouse.batch_size,
            "flushIntervalSeconds": settings.clickhouse.flush_interval_seconds,
            "totalStoredRows": int(ch_storage.get("totalStoredRows", 0) or 0),
            "tableBytes": table_bytes,
            "tableSizeMb": round(table_bytes / (1024 * 1024), 2) if table_bytes > 0 else 0.0,
        }

        # Executive summary combining authoritative ClickHouse + runtime fallback
        t = truth or {}
        c = ch_report or {}
        total_events = int(t.get("total_events", 0) or 0)
        protocol_counts = c.get("protocolCounts") or {"http": 0, "dns": 0, "containment": 0}
        ssh_events = max(
            0,
            total_events
            - int(protocol_counts.get("http", 0))
            - int(protocol_counts.get("dns", 0))
            - int(protocol_counts.get("containment", 0)),
        )

        executive_summary = {
            "totalEvents": total_events,
            "uniqueIps": int(t.get("unique_ips", 0) or 0),
            "uniqueCountries": int(t.get("unique_countries", 0) or 0),
            "totalSessions": int(c.get("totalSessions", 0) or 0),
            "activeSessions": int(t.get("active_sessions", runtime_metrics.get("activeSessions", 0)) or 0),
            "totalConnections": int(t.get("total_connections", runtime_metrics.get("totalConnections", 0)) or 0),
            "totalAuthFailures": int(t.get("total_auth_failures", runtime_metrics.get("totalAuthFailures", 0)) or 0),
            "totalAuthSuccesses": int(c.get("totalAuthSuccesses", runtime_metrics.get("totalAuthSuccesses", 0)) or 0),
            "totalCommands": int(t.get("total_commands", runtime_metrics.get("totalCommands", 0)) or 0),
            "uniqueCommands": int(t.get("unique_commands", 0) or 0),
            "totalBlocks": int(t.get("total_blocks", runtime_metrics.get("totalBlocks", 0)) or 0),
            "blockedIpsCurrent": int(t.get("blocked_ips_current", active_block_count) or 0),
            "avgRisk": round(float(t.get("avg_risk", 0.0) or 0.0), 1),
            "blockRate": round(float(t.get("block_rate", 0.0) or 0.0), 2),
            "mttbMs": round(float(t.get("mttb_ms", runtime_metrics.get("mttbMs", 0.0)) or 0.0), 2),
            "firstEventAt": c.get("firstEventAt", ""),
            "lastEventAt": c.get("lastEventAt", ""),
            "protocolBreakdown": {
                "ssh": ssh_events,
                "http": int(protocol_counts.get("http", 0)),
                "dns": int(protocol_counts.get("dns", 0)),
                "containment": int(protocol_counts.get("containment", 0)),
            },
        }

        backend_diagnostics = {
            "sensor": {
                "hostname": settings.honeypot.hostname,
                "osVersion": settings.honeypot.os_version,
                "serverVersion": settings.honeypot.server_version,
                "uptimeSeconds": round(uptime_seconds, 1),
                "sshPort": settings.honeypot.ssh_port,
                "httpEnabled": settings.honeypot.http_enabled,
                "httpPort": settings.honeypot.http_port,
                "dnsEnabled": settings.honeypot.dns_enabled,
                "dnsPort": settings.honeypot.dns_port,
                "maxConnectionsPerIp": settings.honeypot.max_connections_per_ip,
                "maxConnectionsTotal": settings.honeypot.max_connections_total,
                "connectionWindowSeconds": settings.honeypot.connection_window_seconds,
                "deceptionLevel": settings.deception.level,
                "deceptionMode": settings.llm.deception_mode,
                "seedCanaryKeys": settings.deception.seed_canary_keys,
                "hasshAction": settings.deception.hassh_action,
                "hasshThreshold": settings.deception.hassh_threshold,
            },
            "clickhouse": clickhouse_diag,
            "redis": {
                "connected": bool(pipeline.connected),
                "stream": settings.redis.stream,
                "maxlen": settings.redis.maxlen,
                "pendingEvents": int(pipeline.pending_count),
                "activeBlockKeys": active_block_count,
            },
            "stream": {
                "enabled": bool(settings.stream.enabled),
                "port": settings.stream.port if settings.stream.enabled else 0,
            },
            "anomalyEngine": anomaly_diag,
            "containmentEngine": containment_diag,
            "llmEngine": {
                "provider": settings.llm.provider,
                "model": settings.llm.model,
                "deceptionMode": settings.llm.deception_mode,
                "timeoutSeconds": settings.llm.timeout_seconds,
                "sessionCallLimit": settings.llm.session_call_limit,
                "globalHourlyLimit": settings.llm.global_hourly_limit,
                "apiKeyConfigured": bool(secret_to_str(settings.llm.api_key)),
            },
            "decoys": {
                "count": len(decoy_items),
                "items": decoy_items,
            },
            "runtimeMetrics": runtime_metrics,
        }

        return {
            "ok": True,
            "meta": {
                "generatedAt": generated_at,
                "reportVersion": "2.0",
                "sensorHostname": settings.honeypot.hostname,
                "windowHours": queries._truth_window_hours(),
                "dataSource": "clickhouse+runtime" if ch_report is not None else "runtime",
            },
            "executiveSummary": executive_summary,
            "backendDiagnostics": backend_diagnostics,
            "attackerDossiers": c.get("attackerDossiers", []),
            "threatIntelligence": {
                "countries": c.get("countries", []),
                "mitreMatrix": c.get("mitreMatrix", []),
                "topCommands": c.get("topCommands", []),
                "topCredentials": c.get("topCredentials", []),
                "hasshFingerprints": c.get("hasshFingerprints", []),
                "riskDistribution": c.get(
                    "riskDistribution",
                    {"low": 0, "medium": 0, "high": 0, "critical": 0},
                ),
                "dailyActivity": c.get("dailyActivity", []),
                "containmentActionsBreakdown": c.get("containmentActionsBreakdown", []),
            },
            "recentHighRiskEvents": c.get("recentHighRiskEvents", []),
        }

    return router
