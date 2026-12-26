"""Cover remaining session replay variants."""

from __future__ import annotations

import time
from datetime import UTC, datetime

from cloudsentinel.admin_api import _load_recent_sessions_from_clickhouse
from cloudsentinel.config import load_settings


class FakeResult:
    def __init__(self, rows: list) -> None:
        self.result_rows = rows


class FakeClient:
    def __init__(self, rows: list) -> None:
        self.rows = rows

    def query(self, _query: str) -> FakeResult:
        return FakeResult(self.rows)


def _settings(monkeypatch, rows: list):
    import clickhouse_connect

    monkeypatch.setattr(clickhouse_connect, "get_client", lambda **_kwargs: FakeClient(rows))
    settings = load_settings(
        "src/cloudsentinel/configs/usas-production.yaml",
        "src/cloudsentinel/.env",
    )
    settings.clickhouse.enabled = True
    return settings


def test_session_replay_variants(monkeypatch) -> None:
    now = time.time()
    now_dt = datetime.fromtimestamp(now, tz=UTC)
    old_dt = datetime.fromtimestamp(now - 500, tz=UTC)
    timeline = [
        (now_dt, "cloudsentinel.command.input", "id", "", "", "", "bad", "", "", ""),
        ("bad", "cloudsentinel.command.output", "", "id", "", "", 0, "", "", ""),
        (now_dt, "cloudsentinel.login.failed", "", "", "root", "toor", 1, "publickey", "", ""),
    ]
    row = (
        "sess-variants",
        "10.1.1.1",
        "US",
        "United States",
        "City",
        "1",
        "2",
        "UTC",
        old_dt,
        old_dt,
        old_dt,
        None,
        "",
        "kex;enc",
        "",
        "none",
        0.0,
        timeline,
        [],
        10,
    )
    fallback = (
        "sess-fallback",
        "10.1.1.2",
        "XX",
        "",
        "",
        "",
        "",
        "",
        old_dt,
        old_dt,
        old_dt,
        None,
        "",
        "",
        "SSH-2.0-test",
        "none",
        0.0,
        [(now_dt, "cloudsentinel.session.connect", "", "", "", "", 0, "", "", "")],
        [],
        10,
    )
    settings = _settings(monkeypatch, [row, fallback])
    sessions = _load_recent_sessions_from_clickhouse(settings)
    assert len(sessions) == 2
    assert any(item["id"] == "sess-variants" for item in sessions)


def test_session_replay_includes_http_and_dns_events(monkeypatch) -> None:
    now_dt = datetime.fromtimestamp(time.time(), tz=UTC)
    timeline = [
        (now_dt, "cloudsentinel.session.connect", "", "", "", "", 0, "", "", ""),
        (now_dt, "http.request", "GET http://20.205.118.45:8081/", "HTTP 404", "", "", 0, "", "", ""),
        (now_dt, "cloudsentinel.dns.query", "DNS version.bind", "dns.query", "", "", 0, "", "", ""),
    ]
    row = (
        "sess-http",
        "3.129.187.38",
        "US",
        "United States",
        "City",
        "1",
        "2",
        "UTC",
        now_dt,
        now_dt,
        now_dt,
        None,
        "",
        "",
        "",
        "none",
        0.0,
        timeline,
        ["T1190"],
        5,
    )
    settings = _settings(monkeypatch, [row])
    sessions = _load_recent_sessions_from_clickhouse(settings)
    assert len(sessions) == 1
    session = sessions[0]
    assert "GET http://20.205.118.45:8081/" in session["input"]
    assert "DNS version.bind" in session["input"]
    entries = [(entry["role"], entry["text"]) for entry in session["replay"]]
    assert ("attacker", "GET http://20.205.118.45:8081/") in entries
    assert ("honeypot", "HTTP 404") in entries
    assert ("attacker", "DNS version.bind") in entries


def test_session_replay_auth_text_clarity(monkeypatch) -> None:
    now_dt = datetime.fromtimestamp(time.time(), tz=UTC)
    timeline = [
        (now_dt, "cloudsentinel.login.failed", "", "", "root", "", 1, "publickey", "", ""),
        (now_dt, "cloudsentinel.login.failed", "", "", "root", "", 2, "password", "", ""),
        (now_dt, "cloudsentinel.login.success", "", "", "root", "", 0, "", "", ""),
    ]
    row = (
        "sess-auth-text",
        "10.1.1.3",
        "US",
        "United States",
        "City",
        "1",
        "2",
        "UTC",
        now_dt,
        now_dt,
        now_dt,
        None,
        "",
        "",
        "",
        "none",
        0.0,
        timeline,
        [],
        5,
    )
    settings = _settings(monkeypatch, [row])
    sessions = _load_recent_sessions_from_clickhouse(settings)
    texts = [entry["text"] for entry in sessions[0]["replay"]]
    assert "[AUTH] Failed publickey login for root attempt 1" in texts
    assert "[AUTH] Failed login for root / (empty) attempt 2" in texts
    assert "[AUTH] Login success for root / (empty)" in texts
    assert not any("/ unknown" in text for text in texts)
