"""Cover stress-test connection branches and final shell redirect/error paths."""

from __future__ import annotations

import asyncio
import os
import sys
import types

import pytest

import cloudsentinel.stress_test as stress_module


def test_stress_connection_paths(monkeypatch) -> None:
    class FakeStdout:
        async def read(self, _size: int) -> bytes:
            raise TimeoutError

    class FakeStdin:
        def write(self, _data: bytes) -> None:
            return None

    class FakeProcess:
        stdin = FakeStdin()
        stdout = FakeStdout()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

    class FakeConnection:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        def create_process(self) -> FakeProcess:
            return FakeProcess()

    captured: dict[str, object] = {}

    class FakeSSHClient:
        pass

    def fake_connect(*_args: object, **kwargs: object) -> FakeConnection:
        captured.update(kwargs)
        return FakeConnection()

    fake_asyncssh = types.ModuleType("asyncssh")
    fake_asyncssh.SSHClient = FakeSSHClient
    fake_asyncssh.connect = fake_connect
    monkeypatch.setitem(sys.modules, "asyncssh", fake_asyncssh)
    stress = stress_module.StressTest("127.0.0.1", 22, 1)
    report = asyncio.run(stress.run())
    assert report["total_attempted"] == 1
    client_factory = captured["client_factory"]
    assert callable(client_factory)
    client = client_factory()
    first = client.password_auth_requested()
    assert first == "password_0"
    assert client.password_auth_requested() == first

    def fail_connect(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("ssh down")

    fake_asyncssh.connect = fail_connect
    failed = stress_module.StressTest("127.0.0.1", 22, 1)
    report = asyncio.run(failed.run())
    assert report["failed"] == 1

    stress.connected = 500
    stress.timings = [0.1]
    monkeypatch.setattr(os, "getloadavg", lambda: (_ for _ in ()).throw(OSError("no loadavg")), raising=False)
    assert stress._resource_snapshot()["loadavg"] is None
    assert stress._report(1.0)["successful"] == 500

    async def fake_run(_self: object) -> dict:
        return {"acceptance_pass": False}

    monkeypatch.setattr(stress_module.StressTest, "run", fake_run)
    monkeypatch.setattr(sys, "argv", ["stress_test", "--acceptance"])
    with pytest.raises(SystemExit):
        asyncio.run(stress_module.main())
