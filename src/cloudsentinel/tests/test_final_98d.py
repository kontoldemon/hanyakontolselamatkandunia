"""Final admin helper and entry-point branches."""

from __future__ import annotations

import sys
from pathlib import Path

import cloudsentinel.mttb_benchmark as mttb_module




def test_mttb_main_entry(monkeypatch, tmp_path) -> None:
    async def no_start(_self: object) -> None:
        return None

    async def no_stop(_self: object) -> None:
        return None

    monkeypatch.setattr(mttb_module.CONTAINMENTEngine, "start", no_start)
    monkeypatch.setattr(mttb_module.CONTAINMENTEngine, "stop", no_stop)
    monkeypatch.setattr(
        sys,
        "argv",
        ["mttb_benchmark", "--iterations", "0"],
    )
    path = Path(mttb_module.__file__)
    code = compile(path.read_text(encoding="utf-8"), str(path), "exec")
    exec(code, {"__name__": "__main__", "__package__": mttb_module.__package__, "__file__": str(path)})
