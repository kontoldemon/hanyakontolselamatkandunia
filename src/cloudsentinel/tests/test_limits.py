"""Connection limiter regression tests after extraction."""

from __future__ import annotations

from cloudsentinel.config import load_settings
from cloudsentinel.sensor.limits import ConnectionLimiter


def test_connection_limiter_per_ip_window(monkeypatch) -> None:
    clock = [100.0]
    monkeypatch.setattr("cloudsentinel.sensor.limits.time.monotonic", lambda: clock[0])
    limiter = ConnectionLimiter(max_per_ip=2, max_total=50, window=10)

    assert limiter.acquire_nowait("1.1.1.1") is True
    assert limiter.acquire_nowait("1.1.1.1") is True
    assert limiter.acquire_nowait("1.1.1.1") is False

    clock[0] += 11
    assert limiter.acquire_nowait("1.1.1.1") is True


def test_connection_limiter_total_and_release() -> None:
    limiter = ConnectionLimiter(max_per_ip=10, max_total=1)

    assert limiter.acquire_nowait("1.1.1.1") is True
    assert limiter.acquire_nowait("2.2.2.2") is False
    limiter.release_nowait("1.1.1.1")
    assert limiter.total == 0
    assert limiter.acquire_nowait("2.2.2.2") is True


def test_connection_limiter_evicts_old_entries(monkeypatch) -> None:
    clock = [100.0]
    monkeypatch.setattr("cloudsentinel.sensor.limits.time.monotonic", lambda: clock[0])
    limiter = ConnectionLimiter(max_per_ip=10, max_total=50, window=100, max_entries=1)

    assert limiter.acquire_nowait("1.1.1.1") is True
    clock[0] += 1
    assert limiter.acquire_nowait("2.2.2.2") is True
    assert len(limiter._ips) == 1
    assert "2.2.2.2" in limiter._ips


def test_connection_limiter_settings_env_overrides(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv("CLOUDSENTINEL_MAX_CONNECTIONS_PER_IP", "600")
    monkeypatch.setenv("CLOUDSENTINEL_MAX_CONNECTIONS_TOTAL", "700")
    monkeypatch.setenv("CLOUDSENTINEL_CONNECTION_WINDOW_SECONDS", "30.5")
    settings = load_settings(
        "src/cloudsentinel/configs/usas-production.yaml",
        str(tmp_path / "missing.env"),
    )
    assert settings.honeypot.max_connections_per_ip == 600
    assert settings.honeypot.max_connections_total == 700
    assert settings.honeypot.connection_window_seconds == 30.5


def test_connection_limiter_settings_defaults(monkeypatch, tmp_path) -> None:
    for name in (
        "CLOUDSENTINEL_MAX_CONNECTIONS_PER_IP",
        "CLOUDSENTINEL_MAX_CONNECTIONS_TOTAL",
        "CLOUDSENTINEL_CONNECTION_WINDOW_SECONDS",
    ):
        monkeypatch.delenv(name, raising=False)
    settings = load_settings(
        "src/cloudsentinel/configs/usas-production.yaml",
        str(tmp_path / "missing.env"),
    )
    assert settings.honeypot.max_connections_per_ip == 30
    assert settings.honeypot.max_connections_total == 500
    assert settings.honeypot.connection_window_seconds == 60.0


