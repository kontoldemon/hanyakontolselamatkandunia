"""Cover SSH server lifecycle, TTY fallback, and auth branches."""

from __future__ import annotations

import asyncio
import sys
import time

import pytest

from cloudsentinel.config import load_settings
from cloudsentinel.hassh import HASSHDNA
from cloudsentinel.server import CloudSentinelSSHServer, ConnectionLimiter, TTYLogger


class FakePipeline:
    def __init__(self) -> None:
        self.events: list[tuple[str, dict]] = []

    async def emit(self, envelope: object) -> None:
        self.events.append(("emit", {}))


class FakeContainment:
    async def process_event(self, _session: str, event: dict) -> dict:
        return event


class FakeConn:
    def __init__(self, version: str | None = None) -> None:
        self.version = version
        self.closed = False

    def get_extra_info(self, name: str, default: object = None) -> object:
        if name == "peername":
            return ("8.8.8.8", 54321)
        if name == "client_version":
            return self.version
        return default

    def close(self) -> None:
        self.closed = True


def _server(limiter: ConnectionLimiter | None = None) -> CloudSentinelSSHServer:
    settings = load_settings(
        "src/cloudsentinel/configs/usas-production.yaml",
        "src/cloudsentinel/.env",
    )
    return CloudSentinelSSHServer(
        settings,
        FakePipeline(),  # type: ignore[arg-type]
        FakeContainment(),  # type: ignore[arg-type]
        HASSHDNA(),
        limiter or ConnectionLimiter(max_total=10),
    )


@pytest.mark.asyncio
async def test_tty_fallbacks(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr("pathlib.Path.mkdir", lambda *_args, **_kwargs: (_ for _ in ()).throw(OSError("no dir")))
    broken = TTYLogger("tty-broken")
    await broken.save_async()
    broken.save()

    logger = TTYLogger("tty-sync")
    logger._dir = tmp_path
    logger.record(b"hello")
    monkeypatch.setitem(sys.modules, "aiofiles", None)
    await logger.save_async()
    assert (tmp_path / "tty.log").exists()



def test_tty_sync_save(tmp_path) -> None:
    logger = TTYLogger("tty-no-loop")
    logger._dir = tmp_path
    logger.record(b"world")
    logger.save()
    assert (tmp_path / "tty.raw").read_bytes() == b"world"


@pytest.mark.asyncio
async def test_server_connection_lifecycle() -> None:
    rejected = _server(ConnectionLimiter(max_total=0))
    conn = FakeConn()
    rejected.connection_made(conn)  # type: ignore[arg-type]
    assert conn.closed

    server = _server()
    server.connection_made(FakeConn())  # type: ignore[arg-type]
    assert server._accepted
    server.connection_lost(None)
    await asyncio.sleep(0)


@pytest.mark.asyncio
async def test_rejected_connection_does_not_decrement_active_sessions() -> None:
    from cloudsentinel.metrics import get_metrics

    metrics = get_metrics()
    metrics.record_connect()
    before = metrics.active_sessions
    rejected = _server(ConnectionLimiter(max_total=0))
    rejected.connection_made(FakeConn())  # type: ignore[arg-type]
    rejected.connection_lost(None)
    await asyncio.sleep(0)
    assert metrics.active_sessions == before


@pytest.mark.asyncio
async def test_begin_auth_branches(monkeypatch) -> None:
    server = _server()
    server._accepted = True
    server.started_at = time.time() - 1900
    assert server.begin_auth("root") is False

    server = _server()
    server._accepted = True
    server.conn = FakeConn("SSH-2.0-client")  # type: ignore[assignment]
    monkeypatch.setattr("cloudsentinel.sensor.ssh.extract_hassh", lambda _conn: ("h" * 32, "algs"))
    monkeypatch.setattr(
        server.hassh_dna,
        "lookup",
        lambda _hassh: {"threat_level": "critical", "botnet_family": "unit"},
    )
    assert server.begin_auth("root") is True
    assert server.hassh == "h" * 32

    server = _server()
    server._accepted = True
    server.settings.fingerprinting.enable_hassh = False
    server.conn = FakeConn("SSH-2.0-client")  # type: ignore[assignment]
    assert server.begin_auth("root") is True
    assert server.hassh is None
    assert server.client_version == "SSH-2.0-client"
    await asyncio.sleep(0)

    server = _server()
    server._accepted = True
    server.conn = FakeConn("SSH-2.0-client")  # type: ignore[assignment]
    monkeypatch.setattr(
        "cloudsentinel.sensor.ssh.extract_hassh",
        lambda _conn: ("f" * 32, "client:SSH-2.0-client;server:unit;unknown;none"),
    )
    assert server.begin_auth("root") is True
    assert server.hassh is None
    await asyncio.sleep(0)


@pytest.mark.asyncio
async def test_auth_rejections_and_completion(monkeypatch: pytest.MonkeyPatch) -> None:
    server = _server()
    monkeypatch.setenv("CLOUDSENTINEL_AUTH_ACCEPT_AFTER", "invalid")
    assert server.validate_password("root", "first-try") is False
    assert server.validate_password("root", "second-try") is True
    await asyncio.sleep(0)

    server._auth_attempts = 20
    assert server.validate_password("root", "x") is False

    class BadKey:
        def get_algorithm(self) -> bytes:
            raise RuntimeError("bad key")

    assert server.validate_public_key("root", BadKey()) is False  # type: ignore[arg-type]
    server.auth_completed()
