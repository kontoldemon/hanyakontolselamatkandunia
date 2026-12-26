"""Sixth batch: small gaps to push coverage past 65%."""

from __future__ import annotations

import json

import pytest

from cloudsentinel import geoip
from cloudsentinel.honeyfs_seed import is_text_content
from cloudsentinel.observability import get_tracer, setup_sentry, setup_structlog
from cloudsentinel.threat_reporter import generate_report


def test_geoip_http_success(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = {
        "success": True,
        "country_code": "us",
        "country": "United States",
        "city": "Test City",
        "region": "Test Region",
        "continent_code": "NA",
        "latitude": 1.5,
        "longitude": 2.5,
        "timezone": {"id": "UTC"},
        "connection": {"asn": 1, "isp": "ISP", "org": "Org", "type": "hosting"},
    }

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self) -> bytes:
            return json.dumps(payload).encode()

    monkeypatch.setattr("urllib.request.urlopen", lambda *_args, **_kwargs: FakeResponse())
    monkeypatch.setattr(geoip, "_GEOIP_HTTP_ENABLED", True)
    geoip._geoip_http_cache.clear()
    result = geoip._enrich_http("8.8.8.8")
    assert result is not None
    assert result["country_code"] == "US"
    assert result["isp"] == "ISP"


def test_observability_helpers() -> None:
    setup_sentry("")
    assert setup_structlog() is not None
    assert get_tracer() is not None


def test_honeyfs_text_detection() -> None:
    assert is_text_content(b"hello world") is True
    assert is_text_content(b"\xff\xfe\x00") is False






@pytest.mark.asyncio
async def test_threat_report_with_analysis(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_analysis(_prompt: str) -> dict:
        return {
            "summary": "Test summary",
            "primary_objective": "Recon",
            "confidence": 0.8,
            "model_used": "unit-model",
        }

    monkeypatch.setattr("cloudsentinel.threat_reporter._call_litellm", fake_analysis)
    report = await generate_report(
        "session-analysis",
        attacker_ip="8.8.8.8",
        commands=["whoami"],
        risk_score=50,
    )
    assert report.summary == "Test summary"
    assert report.primary_objective == "Recon"
    assert report.confidence == 0.8
    assert report.model_used == "unit-model"


def test_enrich_http_falls_back_to_ip_api(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    class FakeResponse:
        def __init__(self, body: dict) -> None:
            self.body = body

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self) -> bytes:
            return json.dumps(self.body).encode()

    def fake_urlopen(url, *_args, **_kwargs):
        calls.append(str(url))
        if "ipwho.is" in str(url):
            raise RuntimeError("429 rate limited")
        return FakeResponse({
            "status": "success",
            "country": "Malaysia",
            "countryCode": "MY",
            "regionName": "Perak",
            "city": "Kuala Kangsar",
            "lat": 4.7,
            "lon": 100.9,
            "timezone": "Asia/Kuala_Lumpur",
            "isp": "USAS",
            "org": "USAS",
            "as": "AS152652 USAS",
        })

    monkeypatch.setattr(geoip.urllib.request, "urlopen", fake_urlopen)
    geoip._geoip_http_cache.clear()
    result = geoip._enrich_http("8.8.8.8")
    assert result is not None
    assert result["country_code"] == "MY"
    assert result["country_name"] == "Malaysia"
    assert result["asn"] == "AS152652 USAS"
    assert any("ip-api.com" in url for url in calls)

    def fake_bad_code(url, *_args, **_kwargs):
        if "ipwho.is" in str(url):
            raise RuntimeError("429 rate limited")
        return FakeResponse({"status": "success", "countryCode": "USA", "country": "United States"})

    monkeypatch.setattr(geoip.urllib.request, "urlopen", fake_bad_code)
    geoip._geoip_http_cache.clear()
    fallback = geoip._enrich_http("8.8.4.4")
    assert fallback is not None
    assert fallback["country_code"] == "XX"
