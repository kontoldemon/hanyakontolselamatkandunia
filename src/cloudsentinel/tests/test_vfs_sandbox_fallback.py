import asyncio

from cloudsentinel import vfs_agent as vfs
from cloudsentinel.vfs_agent import LLMSettings, VFSAgent, VFSContext


def _agent(api_key: str = "unit-key") -> VFSAgent:
    settings = LLMSettings(
        provider="litellm",
        endpoint="https://opencode.ai/inference/go/openai/v1",
        model="openai/deepseek-v4.1-flash",
        api_key=api_key,
    )
    return VFSAgent(settings, VFSContext("host", "Ubuntu"))


def test_sandbox_failed_detection() -> None:
    assert VFSAgent._sandbox_failed("Sandbox error: docker not found")
    assert VFSAgent._sandbox_failed("Sandbox timeout exceeded.")
    assert VFSAgent._sandbox_failed("gVisor (runsc) not installed")
    assert VFSAgent._sandbox_failed("Firecracker not installed")
    assert not VFSAgent._sandbox_failed("hello")


def test_complex_command_falls_back_to_llm(monkeypatch) -> None:
    agent = _agent()
    monkeypatch.setattr(vfs, "_reserve_global_llm_call", lambda _limit: True)

    async def failed_sandbox(_command: str, _cwd: str) -> tuple[int, str]:
        return 1, "Sandbox error: docker not found"

    async def fake_llm(_prompt: str) -> str:
        return "check_ok|1234"

    monkeypatch.setattr(agent._sandbox, "execute", failed_sandbox)
    monkeypatch.setattr(agent, "_call_litellm", fake_llm)

    output, mode = asyncio.run(agent.run_command_with_mode("sh -c 'echo hi'"))
    assert output == "check_ok|1234"
    assert mode == "llm"


def test_complex_command_fallback_never_leaks_sandbox_error(monkeypatch) -> None:
    agent = _agent(api_key="")
    monkeypatch.setattr(vfs, "_reserve_global_llm_call", lambda _limit: True)

    async def failed_sandbox(_command: str, _cwd: str) -> tuple[int, str]:
        return 1, "Sandbox error: docker not found"

    monkeypatch.setattr(agent._sandbox, "execute", failed_sandbox)
    output, mode = asyncio.run(agent.run_command_with_mode("sh -c 'echo hi'"))
    assert "Sandbox error" not in output
    assert mode == "deterministic"
