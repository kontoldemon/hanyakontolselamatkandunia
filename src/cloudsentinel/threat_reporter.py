"""
CloudSentinel AI Threat Reporter powered by litellm.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
from datetime import UTC, datetime
from typing import Any

import structlog

logger = structlog.get_logger("cloudsentinel.threat_reporter")


class ThreatReport:
    __slots__ = (
        "attacker_ip",
        "city",
        "commands",
        "confidence",
        "country",
        "generated_at",
        "hassh",
        "mitre_techniques",
        "model_used",
        "primary_objective",
        "risk_score",
        "session_id",
        "summary",
    )

    def __init__(
        self,
        session_id: str,
        attacker_ip: str,
        country: str = "Unknown",
        city: str = "Unknown",
        risk_score: int = 0,
        mitre_techniques: list[str] | None = None,
        hassh: str | None = None,
        commands: list[str] | None = None,
    ) -> None:
        self.session_id = session_id
        self.attacker_ip = attacker_ip
        self.country = country
        self.city = city
        self.risk_score = risk_score
        self.mitre_techniques = mitre_techniques or []
        self.hassh = hassh or ""
        self.commands = commands or []
        self.summary = ""
        self.primary_objective = "Unknown"
        self.confidence = 0.0
        self.model_used = "none"
        self.generated_at = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "session_id": self.session_id,
            "attacker_ip": self.attacker_ip,
            "country": self.country,
            "city": self.city,
            "risk_score": self.risk_score,
            "mitre_techniques": self.mitre_techniques,
            "hassh": self.hassh,
            "commands": self.commands,
            "summary": self.summary,
            "primary_objective": self.primary_objective,
            "confidence": self.confidence,
            "model_used": self.model_used,
            "generated_at": self.generated_at,
        }


def _empty_session_data(session_id: str) -> dict[str, Any]:
    return {
        "session_id": session_id,
        "attacker_ip": "",
        "commands": [],
        "risk_score": 0,
        "mitre_techniques": [],
        "hassh": "",
    }


async def fetch_session_data(session_id: str, redis_url: str = "") -> dict[str, Any]:
    if not redis_url:
        return _empty_session_data(session_id)
    try:
        import redis.asyncio as aioredis

        redis = aioredis.from_url(redis_url, encoding="utf-8", decode_responses=True)
        commands = await redis.lrange(f"cloudsentinel:session:{session_id}:commands", 0, -1)
        ip = await redis.get(f"cloudsentinel:session:{session_id}:ip") or ""
        risk = await redis.get(f"cloudsentinel:session:{session_id}:risk") or "0"
        techniques = await redis.smembers(f"containment:session:{session_id}:techniques")
        hassh = await redis.get(f"containment:session:{session_id}:hassh") or ""
        await redis.aclose()
        return {
            "session_id": session_id,
            "attacker_ip": ip,
            "commands": list(commands) if commands else [],
            "risk_score": int(risk),
            "mitre_techniques": list(techniques),
            "hassh": hassh,
        }
    except Exception as exc:
        logger.debug("Redis session fetch failed: %s", exc)
        return _empty_session_data(session_id)


def _build_analysis_prompt(report: ThreatReport) -> str:
    commands_text = "\n".join(f"  $ {cmd}" for cmd in report.commands[:80])
    techniques_text = ", ".join(report.mitre_techniques[:20]) or "none detected"
    return (
        "You are a cyber threat intelligence analyst.\n"
        "Analyze this honeypot session and return JSON only.\n\n"
        f"Attacker IP: {report.attacker_ip} ({report.city}, {report.country})\n"
        f"Risk Score: {report.risk_score}/100\n"
        f"MITRE Techniques: {techniques_text}\n"
        f"HASSH: {report.hassh or 'N/A'}\n\n"
        "Commands:\n"
        f"{commands_text}\n\n"
        '{"summary":"...", "primary_objective":"...", "confidence":0.0}'
    )


def _parse_json_response(text: str, model: str) -> dict[str, Any]:
    content = text.strip()
    if "```json" in content:
        start = content.index("```json") + 7
        end = content.find("```", start)
        content = content[start:] if end == -1 else content[start:end]
    elif "```" in content:
        start = content.index("```") + 3
        end = content.find("```", start)
        content = content[start:] if end == -1 else content[start:end]
    try:
        parsed = json.loads(content.strip())
        parsed["model_used"] = model
        return parsed
    except json.JSONDecodeError:
        return {
            "summary": content[:700] if content else "LLM returned non-JSON output",
            "primary_objective": "Unknown",
            "confidence": 0.2,
            "model_used": model,
        }


def _litellm_connection_kwargs(*, allow_reasoning: bool = False) -> dict[str, Any]:
    api_key = os.getenv("LLM_API_KEY", "").strip()
    api_base = os.getenv("LLM_ENDPOINT", "").strip()
    kwargs: dict[str, Any] = {}
    if api_key:
        kwargs["api_key"] = api_key
    default_timeout = "30" if allow_reasoning else "8"
    kwargs["timeout"] = float(os.getenv("LLM_TIMEOUT_SECONDS", default_timeout))
    if allow_reasoning and kwargs["timeout"] < 25.0:
        kwargs["timeout"] = 30.0
    if api_base:
        kwargs["api_base"] = api_base
        if "opencode.ai" in api_base:
            kwargs["extra_headers"] = {
                "x-opencode-session": os.getenv("LLM_SESSION_ID", "cloudsentinel-sensor")
            }
            if not allow_reasoning:
                kwargs["extra_body"] = {"reasoning_effort": "none"}
    return kwargs


async def _call_litellm(prompt: str) -> dict[str, Any]:
    try:
        from litellm import acompletion
    except ImportError:
        return {
            "summary": "litellm not installed on sensor",
            "primary_objective": "Unknown",
            "confidence": 0.0,
            "model_used": "none",
        }

    model = os.getenv("LLM_MODEL", "gemini/gemini-2.0-flash")
    fallback_raw = os.getenv(
        "LLM_FALLBACK_MODELS",
        "groq/llama-3.3-70b-versatile,openai/gpt-4o-mini",
    )
    fallbacks = [{"model": m.strip()} for m in fallback_raw.split(",") if m.strip()]
    try:
        response = await acompletion(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2,
            max_tokens=700,
            fallbacks=fallbacks or None,
            **_litellm_connection_kwargs(),
        )
        text = str(response.choices[0].message.content or "")
        return _parse_json_response(text, model)
    except Exception as exc:
        logger.warning("litellm analysis failed: %s", exc)
        return {
            "summary": "LLM analysis unavailable",
            "primary_objective": "Unknown",
            "confidence": 0.0,
            "model_used": "none",
        }


_THINK_TAG_RE = re.compile(r"<think>([\s\S]*?)</think>", re.IGNORECASE)


def _split_thinking_and_content(content: str, explicit_reasoning: str = "") -> tuple[str, str]:
    """Separate inline <think>...</think> tags from the final answer text."""
    reasoning_parts: list[str] = []
    if explicit_reasoning and explicit_reasoning.strip():
        reasoning_parts.append(explicit_reasoning.strip())
    clean = content or ""
    for match in _THINK_TAG_RE.finditer(clean):
        inner = match.group(1).strip()
        if inner:
            reasoning_parts.append(inner)
    clean = _THINK_TAG_RE.sub("", clean).strip()
    return clean, "\n\n".join(reasoning_parts)


def _extract_usage(response: Any, prompt: str, content: str, thinking: str) -> dict[str, Any]:
    """Read token counts from a litellm response, falling back to a char estimate."""
    usage = getattr(response, "usage", None)
    if usage is not None:
        if isinstance(usage, dict):
            prompt_tokens = int(usage.get("prompt_tokens") or 0)
            completion_tokens = int(usage.get("completion_tokens") or 0)
            total_tokens = int(usage.get("total_tokens") or (prompt_tokens + completion_tokens))
            details = usage.get("completion_tokens_details") or {}
            thinking_tokens = int(
                (details.get("reasoning_tokens") if isinstance(details, dict) else getattr(details, "reasoning_tokens", 0))
                or 0
            )
        else:
            prompt_tokens = int(getattr(usage, "prompt_tokens", 0) or 0)
            completion_tokens = int(getattr(usage, "completion_tokens", 0) or 0)
            total_tokens = int(getattr(usage, "total_tokens", 0) or (prompt_tokens + completion_tokens))
            details = getattr(usage, "completion_tokens_details", None)
            thinking_tokens = int(
                (details.get("reasoning_tokens") if isinstance(details, dict) else getattr(details, "reasoning_tokens", 0))
                or 0
            )
        if prompt_tokens > 0 or completion_tokens > 0 or total_tokens > 0:
            return {
                "input_tokens": prompt_tokens,
                "output_tokens": completion_tokens,
                "thinking_tokens": thinking_tokens,
                "total_tokens": total_tokens,
                "estimated": False,
            }

    est_in = max(1, len(prompt) // 4) if prompt else 0
    est_think = (len(thinking) // 4) if thinking else 0
    est_out = max(1, len(content) // 4) if content else 0
    total_out = est_out + est_think
    return {
        "input_tokens": est_in,
        "output_tokens": total_out,
        "thinking_tokens": est_think,
        "total_tokens": est_in + total_out,
        "estimated": True,
    }


async def _call_litellm_raw_detailed(prompt: str) -> dict[str, Any]:
    import time

    try:
        from litellm import acompletion
    except ImportError:
        return {
            "response": "Error: litellm not installed on sensor.",
            "thinking": "",
            "model": "none",
            "thinking_ms": 0,
            "total_ms": 0,
            "usage": {
                "input_tokens": 0,
                "output_tokens": 0,
                "thinking_tokens": 0,
                "total_tokens": 0,
                "estimated": False,
            },
            "tokens_per_sec": 0.0,
        }
    model = os.getenv("LLM_MODEL", "gemini/gemini-2.0-flash")
    fallback_raw = os.getenv("LLM_FALLBACK_MODELS", "groq/llama-3.3-70b-versatile,openai/gpt-4o-mini")
    fallbacks = [{"model": m.strip()} for m in fallback_raw.split(",") if m.strip()]
    started = time.perf_counter()
    try:
        response = await acompletion(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.4,
            max_tokens=2048,
            fallbacks=fallbacks or None,
            **_litellm_connection_kwargs(allow_reasoning=True),
        )
        total_ms = max(1, int((time.perf_counter() - started) * 1000))
        message = response.choices[0].message
        raw_content = str(getattr(message, "content", "") or "")
        psf = getattr(message, "provider_specific_fields", None)
        psf_reasoning = (
            psf.get("reasoning_content") or psf.get("reasoning") or ""
            if isinstance(psf, dict)
            else ""
        )
        explicit_reasoning = str(
            getattr(message, "reasoning_content", "")
            or getattr(message, "reasoning", "")
            or psf_reasoning
            or ""
        )
        clean_content, thinking_text = _split_thinking_and_content(raw_content, explicit_reasoning)
        usage = _extract_usage(response, prompt, clean_content, thinking_text)
        out_tokens = int(usage.get("output_tokens") or 0)
        think_tokens = int(usage.get("thinking_tokens") or 0)
        if think_tokens > 0 and out_tokens > 0:
            thinking_ms = max(1, int(total_ms * min(0.95, think_tokens / out_tokens)))
        elif thinking_text:
            thinking_ms = int(total_ms * 0.45)
        else:
            thinking_ms = total_ms
        tokens_per_sec = round(out_tokens / (total_ms / 1000.0), 1) if total_ms > 0 and out_tokens > 0 else 0.0
        model_used = str(getattr(response, "model", "") or model)
        return {
            "response": clean_content,
            "thinking": thinking_text,
            "model": model_used,
            "thinking_ms": thinking_ms,
            "total_ms": total_ms,
            "usage": usage,
            "tokens_per_sec": tokens_per_sec,
        }
    except Exception as exc:
        logger.warning("litellm chat failed: %s", exc)
        return {
            "response": "I am currently offline or cannot reach the LLM provider.",
            "thinking": "",
            "model": "none",
            "thinking_ms": 0,
            "total_ms": max(1, int((time.perf_counter() - started) * 1000)),
            "usage": {
                "input_tokens": 0,
                "output_tokens": 0,
                "thinking_tokens": 0,
                "total_tokens": 0,
                "estimated": False,
            },
            "tokens_per_sec": 0.0,
        }


async def _call_litellm_raw(prompt: str) -> str:
    result = await _call_litellm_raw_detailed(prompt)
    return str(result.get("response") or "")


def _build_chat_prompt(prompt: str, context: str) -> str:
    return (
        "You are CloudSentinel AI, an expert cybersecurity agent embedded in a live dashboard.\n"
        "You help the user understand honeypot telemetry, attacker behavior, and dashboard stats.\n"
        "STYLE: Be concise, specific and conversational like a senior SOC analyst. "
        "Use 2 to 4 short paragraphs or bullets. Never use em dashes or en dashes; use commas, "
        "periods, or 'to'. Do not use markdown tables, headings, or filler. Do not repeat the question. "
        "Only use facts from the context; if a value is missing, say it is not available.\n\n"
        f"Current Dashboard Context:\n{context}\n\n"
        f"User Query: {prompt}"
    )


async def chat_with_agent_detailed(prompt: str, context: str) -> dict[str, Any]:
    return await _call_litellm_raw_detailed(_build_chat_prompt(prompt, context))


async def stream_chat_with_agent(prompt: str, context: str):
    """Stream NDJSON events: start -> thinking* -> text* -> done."""
    import time

    full_prompt = _build_chat_prompt(prompt, context)
    try:
        from litellm import acompletion
    except ImportError:
        yield {"type": "error", "error": "litellm not installed on sensor"}
        return

    model = os.getenv("LLM_MODEL", "gemini/gemini-2.0-flash")
    started = time.perf_counter()
    first_text_at: float | None = None
    thinking_parts: list[str] = []
    content_parts: list[str] = []
    final_usage: Any = None
    used_model = model

    yield {"type": "start", "model": model}

    try:
        stream = await acompletion(
            model=model,
            messages=[{"role": "user", "content": full_prompt}],
            temperature=0.4,
            max_tokens=2048,
            stream=True,
            stream_options={"include_usage": True},
            **_litellm_connection_kwargs(allow_reasoning=True),
        )
        in_think_tag = False
        async for chunk in stream:
            if getattr(chunk, "model", None):
                used_model = str(chunk.model)
            chunk_usage = getattr(chunk, "usage", None)
            if chunk_usage is not None:
                final_usage = chunk_usage
            choices = getattr(chunk, "choices", None) or []
            if not choices:
                continue
            delta = getattr(choices[0], "delta", None)
            if delta is None:
                continue

            psf = getattr(delta, "provider_specific_fields", None)
            psf_reason = (
                psf.get("reasoning_content") or psf.get("reasoning") or ""
                if isinstance(psf, dict)
                else ""
            )
            reason_delta = str(
                getattr(delta, "reasoning_content", "")
                or getattr(delta, "reasoning", "")
                or psf_reason
                or ""
            )
            if reason_delta:
                thinking_parts.append(reason_delta)
                yield {"type": "thinking", "delta": reason_delta}

            text_delta = str(getattr(delta, "content", "") or "")
            if not text_delta:
                continue

            # Handle inline <think>...</think> tags if a provider emits them inside content
            buf = text_delta
            while buf:
                if in_think_tag:
                    end_idx = buf.lower().find("</think>")
                    if end_idx == -1:
                        thinking_parts.append(buf)
                        yield {"type": "thinking", "delta": buf}
                        buf = ""
                    else:
                        part = buf[:end_idx]
                        if part:
                            thinking_parts.append(part)
                            yield {"type": "thinking", "delta": part}
                        in_think_tag = False
                        buf = buf[end_idx + 8 :]
                else:
                    start_idx = buf.lower().find("<think>")
                    if start_idx == -1:
                        if first_text_at is None and buf.strip():
                            first_text_at = time.perf_counter()
                        content_parts.append(buf)
                        yield {"type": "text", "delta": buf}
                        buf = ""
                    else:
                        before = buf[:start_idx]
                        if before:
                            if first_text_at is None and before.strip():
                                first_text_at = time.perf_counter()
                            content_parts.append(before)
                            yield {"type": "text", "delta": before}
                        in_think_tag = True
                        buf = buf[start_idx + 7 :]

        total_ms = max(1, int((time.perf_counter() - started) * 1000))
        raw_content = "".join(content_parts)
        raw_thinking = "".join(thinking_parts)
        clean_content, thinking_text = _split_thinking_and_content(raw_content, raw_thinking)

        class _UsageHolder:
            usage = final_usage

        usage = _extract_usage(_UsageHolder(), full_prompt, clean_content, thinking_text)
        out_tokens = int(usage.get("output_tokens") or 0)
        if first_text_at is not None:
            thinking_ms = max(1, int((first_text_at - started) * 1000))
        elif thinking_text:
            thinking_ms = total_ms
        else:
            thinking_ms = total_ms
        tokens_per_sec = (
            round(out_tokens / (total_ms / 1000.0), 1)
            if total_ms > 0 and out_tokens > 0
            else 0.0
        )
        yield {
            "type": "done",
            "ok": True,
            "response": clean_content,
            "thinking": thinking_text,
            "model": used_model,
            "thinking_ms": thinking_ms,
            "total_ms": total_ms,
            "usage": usage,
            "tokens_per_sec": tokens_per_sec,
        }
    except Exception as exc:
        logger.warning("litellm stream chat failed: %s", exc)
        yield {
            "type": "error",
            "error": "I am currently offline or cannot reach the LLM provider.",
        }


async def chat_with_agent(prompt: str, context: str) -> str:
    return await _call_litellm_raw(_build_chat_prompt(prompt, context))

async def generate_report(
    session_id: str,
    redis_url: str = "",
    attacker_ip: str = "",
    country: str = "Unknown",
    city: str = "Unknown",
    risk_score: int = 0,
    mitre_techniques: list[str] | None = None,
    hassh: str | None = None,
    commands: list[str] | None = None,
) -> ThreatReport:
    if redis_url and not attacker_ip and not commands:
        data = await fetch_session_data(session_id, redis_url)
        attacker_ip = data.get("attacker_ip", attacker_ip)
        commands = commands or data.get("commands", [])
        risk_score = risk_score or data.get("risk_score", 0)
        mitre_techniques = mitre_techniques or data.get("mitre_techniques", [])
        hassh = hassh or data.get("hassh", "")

    report = ThreatReport(
        session_id=session_id,
        attacker_ip=attacker_ip or "unknown",
        country=country,
        city=city,
        risk_score=risk_score,
        mitre_techniques=mitre_techniques,
        hassh=hassh,
        commands=commands or [],
    )
    if not report.commands:
        report.summary = "No command telemetry captured for this session yet."
        report.primary_objective = "Unknown"
        report.confidence = 0.0
        report.model_used = "none"
        report.generated_at = datetime.now(UTC).isoformat()
        return report

    analysis = await _call_litellm(_build_analysis_prompt(report))
    report.summary = analysis.get("summary", "Analysis unavailable")
    report.primary_objective = analysis.get("primary_objective", "Unknown")
    report.confidence = float(analysis.get("confidence", 0.0))
    report.model_used = analysis.get("model_used", "unknown")
    report.generated_at = datetime.now(UTC).isoformat()
    return report


async def generate_report_string(report: ThreatReport) -> str:
    techniques = ", ".join(report.mitre_techniques) if report.mitre_techniques else "none"
    return (
        "CLOUDSENTINEL AI THREAT REPORT\n"
        f"Session:    {report.session_id}\n"
        f"Attacker:   {report.attacker_ip} ({report.city}, {report.country})\n"
        f"Risk:       {report.risk_score}/100\n"
        f"Objective:  {report.primary_objective}\n"
        f"Confidence: {report.confidence:.0%}\n"
        f"Model:      {report.model_used}\n"
        f"Techniques: {techniques}\n"
        f"HASSH:      {report.hassh or 'N/A'}\n"
        f"Generated:  {report.generated_at}\n"
        f"{report.summary}\n"
    )


async def main() -> None:
    report = await generate_report("session_demo_001")
    print(await generate_report_string(report))
    print(json.dumps(report.to_dict(), indent=2))


if __name__ == "__main__":
    asyncio.run(main())
