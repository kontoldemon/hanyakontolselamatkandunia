from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from pydantic import SecretStr

from cloudsentinel.admin_api import create_admin_app
from cloudsentinel.config import Settings


def _make_settings() -> Settings:
    settings = Settings()
    settings.admin.token = SecretStr("test-secret-token")
    settings.clickhouse.enabled = False
    return settings


def test_intelligence_report_requires_auth() -> None:
    pipeline = MagicMock(connected=True, pending_count=0)
    app = create_admin_app(_make_settings(), pipeline)
    client = TestClient(app)
    res = client.get("/intelligence/report")
    assert res.status_code == 401


def test_intelligence_report_returns_runtime_and_diagnostics() -> None:
    pipeline = MagicMock(connected=True, pending_count=3)
    anomaly = MagicMock(
        stats={
            "model_ready": True,
            "total_commands_analyzed": 42,
            "anomalies_detected": 5,
        }
    )
    app = create_admin_app(_make_settings(), pipeline, anomaly=anomaly)
    client = TestClient(app)

    fake_truth = {
        "total_events": 1200,
        "unique_ips": 18,
        "unique_countries": 6,
        "active_sessions": 2,
        "total_connections": 200,
        "total_auth_failures": 150,
        "total_commands": 90,
        "unique_commands": 25,
        "total_blocks": 4,
        "blocked_ips_current": 3,
        "mttb_ms": 84.5,
        "avg_risk": 34.2,
        "block_rate": 2.0,
    }
    fake_ch = {
        "firstEventAt": "2026-11-28T05:12:29",
        "lastEventAt": "2026-12-26T05:50:00",
        "totalSessions": 210,
        "totalAuthSuccesses": 30,
        "protocolCounts": {"http": 12, "dns": 8, "containment": 4},
        "riskDistribution": {"low": 1000, "medium": 150, "high": 30, "critical": 20},
        "storage": {"totalStoredRows": 1200, "tableBytes": 2 * 1024 * 1024},
        "attackerDossiers": [
            {
                "ip": "92.118.39.78",
                "countryCode": "RO",
                "countryName": "Romania",
                "city": "Bucharest",
                "timezone": "Europe/Bucharest",
                "totalEvents": 121,
                "sessionCount": 12,
                "failedLogins": 40,
                "successfulLogins": 2,
                "commandCount": 10,
                "firstSeen": "2026-12-24T00:01:00",
                "lastSeen": "2026-12-24T15:00:00",
                "maxRisk": 75,
                "avgRisk": 38.0,
                "lastContainmentAction": "eventgrid_published",
                "maxMttbMs": 82.1,
                "blocked": True,
                "hasshHashes": ["0aa516aa4b28cae900741cb9578e527e"],
                "clientVersions": ["SSH-2.0-Go"],
                "mitreTechniques": ["T1110", "T1082"],
                "topUsernames": ["root"],
                "sampleCommands": ["uname -a"],
            }
        ],
        "countries": [{"countryCode": "RO", "countryName": "Romania", "events": 121, "uniqueIps": 1, "maxRisk": 75, "blocks": 1}],
        "mitreMatrix": [{"techniqueId": "T1110", "events": 40, "uniqueIps": 1}],
        "topCommands": [{"command": "uname -a", "count": 10, "uniqueIps": 1, "maxRisk": 35}],
        "topCredentials": [{"username": "root", "password": "123", "count": 15}],
        "hasshFingerprints": [],
        "dailyActivity": [{"day": "2026-12-24", "events": 121, "uniqueIps": 1, "commands": 10, "blocks": 1}],
        "containmentActionsBreakdown": [{"action": "eventgrid_published", "count": 4}],
        "recentHighRiskEvents": [],
    }

    with (
        patch("cloudsentinel.api.queries.load_truth_summary_async", new=AsyncMock(return_value=fake_truth)),
        patch("cloudsentinel.api.queries.load_intelligence_report_async", new=AsyncMock(return_value=fake_ch)),
    ):
        res = client.get(
            "/intelligence/report",
            headers={"Authorization": "Bearer test-secret-token"},
        )

    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True
    assert body["meta"]["dataSource"] == "clickhouse+runtime"
    assert body["executiveSummary"]["totalEvents"] == 1200
    assert body["executiveSummary"]["protocolBreakdown"]["ssh"] == 1176
    assert body["backendDiagnostics"]["clickhouse"]["tableSizeMb"] == 2.0
    assert body["backendDiagnostics"]["anomalyEngine"]["model_ready"] is True
    assert body["backendDiagnostics"]["redis"]["pendingEvents"] == 3
    assert body["backendDiagnostics"]["decoys"]["count"] >= 1
    assert len(body["attackerDossiers"]) == 1
    assert body["attackerDossiers"][0]["ip"] == "92.118.39.78"
