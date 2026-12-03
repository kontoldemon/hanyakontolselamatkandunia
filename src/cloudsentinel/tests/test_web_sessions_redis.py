"""Redis-backed coverage for the Web Dashboard sessions router."""

from __future__ import annotations

import json
import time
import types

from fastapi import FastAPI
from fastapi.testclient import TestClient

from cloudsentinel.api.routers.web_sessions import (
    REVOKED_TTL_SECONDS,
    WEB_SESSION_INDEX_KEY,
    WEB_SESSION_PREFIX,
    WEB_SESSION_REVOKED_PREFIX,
    build_web_sessions_router,
)


class FakeRedis:
    def __init__(self) -> None:
        self.values: dict[str, bytes] = {}
        self.sets: dict[str, set[str | bytes]] = {}
        self.calls: list[tuple[str, str]] = []
        self.raise_on: set[str] = set()

    async def smembers(self, key: str) -> set[str | bytes]:
        self.calls.append(("smembers", key))
        if "smembers" in self.raise_on:
            raise RuntimeError("redis down")
        return self.sets.get(key, set())

    async def get(self, key: str) -> bytes | None:
        self.calls.append(("get", key))
        if "get" in self.raise_on:
            raise RuntimeError("redis down")
        return self.values.get(key)

    async def set(self, key: str, value: str, ex: int | None = None) -> None:
        self.calls.append(("set", key))
        if "set" in self.raise_on:
            raise RuntimeError("redis down")
        self.values[key] = str(value).encode()

    async def delete(self, key: str) -> None:
        self.calls.append(("delete", key))
        if "delete" in self.raise_on:
            raise RuntimeError("redis down")
        self.values.pop(key, None)

    async def sadd(self, key: str, *members: str) -> None:
        self.calls.append(("sadd", key))
        if "sadd" in self.raise_on:
            raise RuntimeError("redis down")
        self.sets.setdefault(key, set()).update(members)

    async def srem(self, key: str, *members: str) -> None:
        self.calls.append(("srem", key))
        if "srem" in self.raise_on:
            raise RuntimeError("redis down")
        self.sets.setdefault(key, set()).difference_update(members)


def _client(redis: FakeRedis | None) -> TestClient:
    pipeline = types.SimpleNamespace(_redis=redis) if redis is not None else None
    app = FastAPI()
    app.include_router(build_web_sessions_router(lambda: True, pipeline))
    return TestClient(app)


def test_redis_session_lifecycle() -> None:
    redis = FakeRedis()
    client = _client(redis)
    now = int(time.time() * 1000)

    res = client.post(
        "/admin/web-sessions",
        json={
            "sid": "sid-redis",
            "username": "admin",
            "ip": "203.0.113.10",
            "user_agent": "Mozilla/5.0",
            "created_at_ms": now,
            "last_seen_ms": now,
            "exp_ms": now + 3600_000,
        },
    )
    assert res.status_code == 200
    assert f"{WEB_SESSION_PREFIX}sid-redis" in redis.values
    assert "sid-redis" in redis.sets[WEB_SESSION_INDEX_KEY]

    listing = client.get("/admin/web-sessions").json()
    assert [item["sid"] for item in listing["sessions"]] == ["sid-redis"]
    assert client.get("/admin/web-sessions/sid-redis/status").json()["active"] is True

    client.delete("/admin/web-sessions/sid-redis")
    assert f"{WEB_SESSION_PREFIX}sid-redis" not in redis.values
    assert f"{WEB_SESSION_REVOKED_PREFIX}sid-redis" in redis.values
    assert client.get("/admin/web-sessions/sid-redis/status").json()["revoked"] is True


def test_redis_stale_and_expired_sessions_are_pruned() -> None:
    redis = FakeRedis()
    now = int(time.time() * 1000)
    redis.sets[WEB_SESSION_INDEX_KEY] = {b"expired", b"missing", "live"}
    redis.values[f"{WEB_SESSION_PREFIX}expired"] = json.dumps(
        {"sid": "expired", "exp_ms": now - 1, "last_seen_ms": now}
    ).encode()
    redis.values[f"{WEB_SESSION_PREFIX}live"] = json.dumps(
        {"sid": "live", "exp_ms": now + 3600_000, "last_seen_ms": now}
    ).encode()

    client = _client(redis)
    listing = client.get("/admin/web-sessions").json()
    assert [item["sid"] for item in listing["sessions"]] == ["live"]
    assert ("srem", WEB_SESSION_INDEX_KEY) in redis.calls


def test_redis_errors_fall_back_and_do_not_break_actions() -> None:
    redis = FakeRedis()
    client = _client(redis)
    now = int(time.time() * 1000)

    redis.raise_on = {"smembers", "get", "set", "delete", "sadd", "srem"}
    assert client.get("/admin/web-sessions").json()["sessions"] == []
    res = client.post(
        "/admin/web-sessions",
        json={"sid": "sid-fallback", "exp_ms": now + 3600_000},
    )
    assert res.status_code == 200
    assert client.get("/admin/web-sessions/sid-fallback/status").json()["active"] is True
    assert client.get("/admin/web-sessions/sid-fallback/status").json()["revoked"] is False
    client.delete("/admin/web-sessions/sid-fallback")
    assert client.get("/admin/web-sessions/sid-fallback/status").json()["revoked"] is True


def test_memory_sessions_expire_and_revoke_others_with_redis() -> None:
    redis = FakeRedis()
    client = _client(redis)
    now = int(time.time() * 1000)
    for sid in ("sid-keep", "sid-drop-1", "sid-drop-2"):
        client.post(
            "/admin/web-sessions",
            json={"sid": sid, "exp_ms": now + 3600_000},
        )
    resp = client.post(
        "/admin/web-sessions/revoke-others",
        json={"keep_sid": "sid-keep"},
    ).json()
    assert resp == {"ok": True, "revoked_count": 2}
    assert client.get("/admin/web-sessions/sid-drop-1/status").json()["revoked"] is True

    client.post(
        "/admin/web-sessions",
        json={"sid": "sid-expired", "exp_ms": now - 1},
    )
    assert "sid-expired" not in [item["sid"] for item in client.get("/admin/web-sessions").json()["sessions"]]


def test_memory_prune_bad_sids_and_expired_revocations(monkeypatch) -> None:
    client = _client(None)
    now = int(time.time() * 1000)

    assert client.post("/admin/web-sessions", json={}).status_code == 400
    assert client.delete("/admin/web-sessions/%20").status_code == 400

    client.post(
        "/admin/web-sessions",
        json={"sid": "sid-old", "exp_ms": now - 1},
    )
    assert client.get("/admin/web-sessions").json()["sessions"] == []

    client.post(
        "/admin/web-sessions",
        json={"sid": "sid-revoked", "exp_ms": now + 3600_000},
    )
    client.delete("/admin/web-sessions/sid-revoked")
    future = time.time() + REVOKED_TTL_SECONDS + 10
    monkeypatch.setattr(
        "cloudsentinel.api.routers.web_sessions.time.time",
        lambda: future,
    )
    assert client.get("/admin/web-sessions").json()["sessions"] == []
    assert client.get("/admin/web-sessions/sid-revoked/status").json()["revoked"] is False
