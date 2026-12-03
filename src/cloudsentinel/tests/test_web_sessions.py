"""Tests for the Web Dashboard sessions router."""

from __future__ import annotations

import time
from fastapi import FastAPI
from fastapi.testclient import TestClient

from cloudsentinel.api.routers.web_sessions import build_web_sessions_router


def _make_app() -> TestClient:
    app = FastAPI()
    app.include_router(build_web_sessions_router(lambda: True, pipeline=None))
    return TestClient(app)


def test_web_session_register_list_and_revoke() -> None:
    client = _make_app()
    now = int(time.time() * 1000)

    res = client.post(
        "/admin/web-sessions",
        json={
            "sid": "sid-1",
            "username": "admin",
            "ip": "203.0.113.10",
            "user_agent": "Mozilla/5.0 Chrome/131.0",
            "created_at_ms": now,
            "last_seen_ms": now,
            "exp_ms": now + 3600_000,
        },
    )
    assert res.status_code == 200
    assert res.json()["sid"] == "sid-1"

    listing = client.get("/admin/web-sessions").json()
    assert listing["ok"] is True
    assert len(listing["sessions"]) == 1
    assert listing["sessions"][0]["sid"] == "sid-1"

    status = client.get("/admin/web-sessions/sid-1/status").json()
    assert status == {"ok": True, "revoked": False, "active": True}

    rev = client.delete("/admin/web-sessions/sid-1").json()
    assert rev == {"ok": True, "revoked": "sid-1"}

    status_after = client.get("/admin/web-sessions/sid-1/status").json()
    assert status_after == {"ok": True, "revoked": True, "active": False}
    assert client.get("/admin/web-sessions").json()["sessions"] == []


def test_web_session_revoke_others() -> None:
    client = _make_app()
    now = int(time.time() * 1000)
    for sid in ("sid-keep", "sid-drop-1", "sid-drop-2"):
        client.post(
            "/admin/web-sessions",
            json={"sid": sid, "exp_ms": now + 3600_000},
        )

    resp = client.post("/admin/web-sessions/revoke-others", json={"keep_sid": "sid-keep"}).json()
    assert resp == {"ok": True, "revoked_count": 2}

    remaining = [s["sid"] for s in client.get("/admin/web-sessions").json()["sessions"]]
    assert remaining == ["sid-keep"]
    assert client.get("/admin/web-sessions/sid-drop-1/status").json()["revoked"] is True
    assert client.get("/admin/web-sessions/sid-keep/status").json()["revoked"] is False
