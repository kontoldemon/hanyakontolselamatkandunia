package com.cloudsentinel.mobile

import com.cloudsentinel.mobile.core.network.ApiClient
import com.cloudsentinel.mobile.core.network.ClusterStatsResponse
import com.cloudsentinel.mobile.core.network.MobileAlertsResponse
import com.cloudsentinel.mobile.core.network.MobileSessionsResponse
import com.cloudsentinel.mobile.core.network.QrPairingPayload
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ApiClientAndModelsTest {

    @Test
    fun create_acceptsHttpsUrlAndTrimsTrailingSlash() {
        val api = ApiClient.create("  https://cloudsentinel.example.com/  ", "tok-123")
        assertNotNull(api)
    }

    @Test(expected = IllegalArgumentException::class)
    fun create_rejectsNonHttpScheme() {
        ApiClient.create("ftp://cloudsentinel.example.com")
    }

    @Test(expected = IllegalArgumentException::class)
    fun create_rejectsBlankUrl() {
        ApiClient.create("   ")
    }

    @Test
    fun qrPairingPayload_decodesWithDefaultsAndIgnoresUnknownKeys() {
        val raw = """
            {
              "serverUrl": "https://sensor.example.com",
              "pairingCode": "ABCD-1234",
              "extraField": "ignored"
            }
        """.trimIndent()

        val payload = ApiClient.json.decodeFromString<QrPairingPayload>(raw)
        assertEquals(1, payload.v)
        assertEquals("https://sensor.example.com", payload.serverUrl)
        assertEquals("ABCD-1234", payload.pairingCode)
        assertEquals("", payload.pairingToken)
    }

    @Test
    fun mobileAlertsResponse_preservesCamelCaseFields() {
        val raw = """
            {
              "ok": true,
              "deviceId": "dev-1",
              "alerts": [
                {
                  "id": "alt-99",
                  "ip": "203.0.113.5",
                  "country": "MY",
                  "riskScore": 85,
                  "eventType": "CONTAINMENT_BLOCK",
                  "summary": "Blocked SSH brute force",
                  "mitreId": "T1110",
                  "blocked": true,
                  "timestampMs": 1733200000123
                }
              ]
            }
        """.trimIndent()

        val resp = ApiClient.json.decodeFromString<MobileAlertsResponse>(raw)
        assertTrue(resp.ok)
        assertEquals("dev-1", resp.deviceId)
        assertEquals(1, resp.alerts.size)
        val alert = resp.alerts.first()
        assertEquals(85, alert.riskScore)
        assertEquals("T1110", alert.mitreId)
        assertEquals(1733200000123L, alert.timestampMs)
        assertTrue(alert.blocked)
    }

    @Test
    fun clusterStatsAndSessions_decodeLiveSensorFields() {
        val statsRaw = """
            {
              "ok": true,
              "deviceId": "dev-1",
              "events_total": 18240,
              "mttb_seconds": 0.117,
              "containment_dry_run": true,
              "deception_level": "restricted",
              "hassh_action": "drop"
            }
        """.trimIndent()

        val stats = ApiClient.json.decodeFromString<ClusterStatsResponse>(statsRaw)
        assertTrue(stats.ok)
        assertEquals(18240L, stats.events_total)
        assertEquals(0.117, stats.mttb_seconds, 0.0001)
        assertTrue(stats.containment_dry_run)
        assertEquals("restricted", stats.deception_level)
        assertEquals("drop", stats.hassh_action)

        val sessionsRaw = """
            {
              "ok": true,
              "deviceId": "dev-1",
              "sessions": [
                {
                  "id": "sess-1",
                  "ip": "198.51.100.42",
                  "session_count": 50,
                  "session_count_capped": true,
                  "risk_score": 100,
                  "blocked": false
                }
              ]
            }
        """.trimIndent()

        val sessions = ApiClient.json.decodeFromString<MobileSessionsResponse>(sessionsRaw)
        assertTrue(sessions.ok)
        assertEquals(1, sessions.sessions.size)
        assertTrue(sessions.sessions.first().session_count_capped)
        assertEquals(100, sessions.sessions.first().risk_score)
        assertFalse(sessions.sessions.first().blocked)
    }
}
