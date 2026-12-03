"""Active Web Dashboard session tracking and revocation endpoints."""

from __future__ import annotations

import json
import time
from typing import Any, Callable

from fastapi import APIRouter, Depends, HTTPException

WEB_SESSION_PREFIX = "web:session:"
WEB_SESSION_REVOKED_PREFIX = "web:session:revoked:"
WEB_SESSION_INDEX_KEY = "web:sessions:index"
REVOKED_TTL_SECONDS = 60 * 60 * 8


def build_web_sessions_router(
    require_auth: Callable[..., Any],
    pipeline: Any = None,
) -> APIRouter:
    """Build router for tracking and revoking Web Dashboard sessions."""
    router = APIRouter()
    mem_sessions: dict[str, dict[str, Any]] = {}
    mem_revoked: dict[str, int] = {}

    def _redis() -> Any:
        return getattr(pipeline, "_redis", None) if pipeline is not None else None

    def _now_ms() -> int:
        return int(time.time() * 1000)

    def _prune_mem(now_ms: int) -> None:
        expired_sids = [
            sid for sid, item in mem_sessions.items()
            if int(item.get("exp_ms") or 0) <= now_ms
        ]
        for sid in expired_sids:
            mem_sessions.pop(sid, None)
        expired_rev = [
            sid for sid, exp_ms in mem_revoked.items()
            if exp_ms <= now_ms
        ]
        for sid in expired_rev:
            mem_revoked.pop(sid, None)

    async def _list_sessions() -> list[dict[str, Any]]:
        now_ms = _now_ms()
        redis = _redis()
        if redis is not None:
            try:
                sids = await redis.smembers(WEB_SESSION_INDEX_KEY)
                items: list[dict[str, Any]] = []
                stale: list[str] = []
                for raw_sid in sids or []:
                    sid = raw_sid.decode() if isinstance(raw_sid, bytes) else str(raw_sid)
                    raw_val = await redis.get(f"{WEB_SESSION_PREFIX}{sid}")
                    if not raw_val:
                        stale.append(sid)
                        continue
                    text = raw_val.decode() if isinstance(raw_val, bytes) else str(raw_val)
                    item = json.loads(text)
                    if int(item.get("exp_ms") or 0) <= now_ms:
                        stale.append(sid)
                        continue
                    items.append(item)
                if stale:
                    await redis.srem(WEB_SESSION_INDEX_KEY, *stale)
                items.sort(key=lambda x: int(x.get("last_seen_ms") or 0), reverse=True)
                return items
            except Exception:
                pass
        _prune_mem(now_ms)
        return sorted(
            mem_sessions.values(),
            key=lambda x: int(x.get("last_seen_ms") or 0),
            reverse=True,
        )

    async def _revoke_sid(sid: str) -> None:
        now_ms = _now_ms()
        mem_sessions.pop(sid, None)
        mem_revoked[sid] = now_ms + REVOKED_TTL_SECONDS * 1000
        redis = _redis()
        if redis is not None:
            try:
                await redis.delete(f"{WEB_SESSION_PREFIX}{sid}")
                await redis.srem(WEB_SESSION_INDEX_KEY, sid)
                await redis.set(
                    f"{WEB_SESSION_REVOKED_PREFIX}{sid}",
                    "1",
                    ex=REVOKED_TTL_SECONDS,
                )
            except Exception:
                pass

    @router.get("/admin/web-sessions", dependencies=[Depends(require_auth)])
    async def list_web_sessions() -> dict[str, Any]:
        return {"ok": True, "sessions": await _list_sessions()}

    @router.post("/admin/web-sessions", dependencies=[Depends(require_auth)])
    async def register_web_session(body: dict[str, Any]) -> dict[str, Any]:
        sid = str(body.get("sid") or "").strip()[:128]
        if not sid:
            raise HTTPException(status_code=400, detail="sid is required")
        now_ms = _now_ms()
        exp_ms = int(body.get("exp_ms") or (now_ms + REVOKED_TTL_SECONDS * 1000))
        record = {
            "sid": sid,
            "username": str(body.get("username") or "admin")[:64],
            "ip": str(body.get("ip") or "unknown")[:64],
            "user_agent": str(body.get("user_agent") or "Unknown Browser")[:256],
            "created_at_ms": int(body.get("created_at_ms") or now_ms),
            "last_seen_ms": int(body.get("last_seen_ms") or now_ms),
            "exp_ms": exp_ms,
        }
        mem_sessions[sid] = record
        mem_revoked.pop(sid, None)
        redis = _redis()
        if redis is not None:
            ttl_sec = max(60, int((exp_ms - now_ms) / 1000))
            try:
                await redis.set(f"{WEB_SESSION_PREFIX}{sid}", json.dumps(record), ex=ttl_sec)
                await redis.sadd(WEB_SESSION_INDEX_KEY, sid)
                await redis.delete(f"{WEB_SESSION_REVOKED_PREFIX}{sid}")
            except Exception:
                pass
        return {"ok": True, "sid": sid}

    @router.get("/admin/web-sessions/{sid}/status", dependencies=[Depends(require_auth)])
    async def web_session_status(sid: str) -> dict[str, Any]:
        now_ms = _now_ms()
        _prune_mem(now_ms)
        redis = _redis()
        if redis is not None:
            try:
                revoked_raw = await redis.get(f"{WEB_SESSION_REVOKED_PREFIX}{sid}")
                if revoked_raw:
                    return {"ok": True, "revoked": True, "active": False}
                active_raw = await redis.get(f"{WEB_SESSION_PREFIX}{sid}")
                return {"ok": True, "revoked": False, "active": bool(active_raw)}
            except Exception:
                pass
        if sid in mem_revoked:
            return {"ok": True, "revoked": True, "active": False}
        return {"ok": True, "revoked": False, "active": sid in mem_sessions}

    @router.post("/admin/web-sessions/revoke-others", dependencies=[Depends(require_auth)])
    async def revoke_other_web_sessions(body: dict[str, Any]) -> dict[str, Any]:
        keep_sid = str(body.get("keep_sid") or "").strip()
        sessions = await _list_sessions()
        revoked_count = 0
        for item in sessions:
            sid = str(item.get("sid") or "")
            if sid and sid != keep_sid:
                await _revoke_sid(sid)
                revoked_count += 1
        return {"ok": True, "revoked_count": revoked_count}

    @router.delete("/admin/web-sessions/{sid}", dependencies=[Depends(require_auth)])
    async def revoke_web_session(sid: str) -> dict[str, Any]:
        clean_sid = sid.strip()
        if not clean_sid:
            raise HTTPException(status_code=400, detail="sid is required")
        await _revoke_sid(clean_sid)
        return {"ok": True, "revoked": clean_sid}

    return router
