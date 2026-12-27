# CloudSentinel Android Companion

Last reviewed: 2026-11-30.

This document covers the native Android companion app, the sensor-side mobile API, pairing, push notifications, the mobile UI system, security boundaries, and debugging. For the system-wide design, read `docs/ARCHITECTURE.md` first. For the web dashboard UI, read `docs/DASHBOARD_UI.md`.

<p align="center">
  <img src="images/android-tour.gif" alt="Android screen tour" width="300" />
</p>

## 1. Purpose

The Android app is a mobile SOC companion for the same CloudSentinel sensor. It does not replace the web dashboard. It is for quick triage and emergency controls when the operator is away from a browser:

- View war-room KPIs, sensor reachability, and the live ingress state.
- Review recent attackers in a dedicated Sessions tab, search and filter them, and inspect captured commands.
- Review the latest threat alerts and block a source IP.
- Inspect attacker sessions, risk, MITRE techniques, HASSH fingerprints, and captured commands.
- Ask the sensor-side AI copilot for triage help, with a cancellable request.
- Pause or resume honeypot ingress from the phone.
- Receive Firebase Cloud Messaging (FCM) alerts with a `[Block IP]` action.
- Switch between Light, Dark, and System themes.

The app talks to the **sensor admin API**, not directly to ClickHouse, Redis, Event Grid, or the NSG.

## 2. System context

```text
Web dashboard (Vercel)
  -> /api/cloudsentinel/mobile (server-side admin token)
       -> sensor admin API /mobile/pairing-token
            -> 5-minute pairing code + pairing token + QR payload

Android app
  -> QR scan, one-click deep link, or manual pairing
  -> POST /mobile/pair (code + pairing token + FCM token)
       <- scoped device token (cs_mob_*)
  -> Bearer device token on every later call
       -> /mobile/dashboard
       -> /mobile/alerts
       -> /mobile/sessions
       -> /mobile/block-ip
       -> /mobile/exposure
       -> /mobile/policy
       -> /mobile/runtime-controls
       -> /mobile/ai-copilot
       -> /mobile/fcm-token

Sensor admin API
  -> Redis / ClickHouse / CONTAINMENT / pipeline
  -> FCM HTTP v1 (Firebase service account OAuth, or a static access token override)
       -> Android FirebaseMessagingService
```

The web dashboard is the normal admin plane. The mobile API is a scoped device plane; a paired device token is not an admin token and must not be accepted by `/admin/*` routes.

## 3. Screens and navigation

The app has five bottom-navigation destinations:

| Screen | File | Main behavior |
|---|---|---|
| War Room | `ui/warroom/WarRoomScreen.kt` | KPI cards, top origin, active attackers, sensor status, SSH honeypot ingress control |
| Sessions | `ui/sessions/SessionsScreen.kt` | Latest attackers grouped by IP, search and risk filters, HASSH and command counts |
| Alerts | `ui/alerts/AlertFeedScreen.kt` | Recent alerts, risk filtering, block action, open session inspector |
| Copilot | `ui/copilot/AiCopilotScreen.kt` | Chat UI backed by `/mobile/ai-copilot`, thinking indicator, stop control, markdown rendering |
| Settings | `ui/settings/MobileSettingsScreen.kt` | Server/device status, alert policy, sensor defense, gateway, appearance, unpair |
| Pairing | `ui/pairing/PairingScreen.kt` | Manual pairing, QR scanner, debug-only dev preview |
| Session inspector | `ui/forensics/SessionInspectorSheet.kt` | Attacker IP, country, risk, MITRE, HASSH, captured commands, timed block actions |

The activity is `MainActivity.kt`. The repository/state holder is `AlertRepository.kt`; it polls alerts, dashboard stats, and sessions **every 3 seconds in parallel** while paired. The web dashboard uses Socket.IO for live data; the app is polling-based.

### 3.1 Shared UI components

Cross-screen components live in `ui/components/`:

- `CloudSentinelTopBar`: the shield mark and screen title used by every tab.
- `SpotifyBottomNavBar`: the five-tab bar, with `22.dp` horizontal inset and navigation-bar padding so edge tabs do not crowd the bezel.
- `OfflineBanner`: the amber "No internet or sensor unreachable" banner.

Settings content is split into `ui/settings/SettingsComponents.kt` and `ui/settings/SettingsSheets.kt`. Keep new sheets, dialogs, and reusable rows out of the screen files. Target: screen composables under 300 lines, with extracted feature components.

### 3.2 Honest network and sensor state

Reachability is tri-state (`Boolean?`). Never show live language when the sensor is unreachable:

| State | UI |
|---|---|
| `true` | Live status, `Connected`, `Ingress Active`, `ONLINE` |
| `false` | `Offline · Sensor unreachable` or `Sensor unreachable`, amber or rose |
| `null` with no cached stats | `Connecting...` or `Checking connection...`, muted |

The War Room, Sessions, and Alerts tabs use `OfflineBanner` and do not present stale data as live. The Settings device card uses the same tri-state.

### 3.3 Theme and system bars

- Theme modes: **Light**, **Dark**, **System**. Default is Light; the choice is persisted in `ThemePreference`.
- The Appearance section uses a dropdown, not a row of buttons.
- All surfaces and text use the palette in `core/theme/Color.kt`; screens do not hardcode dark-only colors.
- The Android status and navigation bars stay visible. Their background and icon contrast follow the in-app theme (`isAppearanceLightStatusBars` / `isAppearanceLightNavigationBars`).
- The top bar and bottom bar use the app palette; no edge-to-edge hidden-bar mode is used.

### 3.4 Session inspector

- The sheet has a drag handle and status-bar padding; it must not start against the status bar.
- Risk is clamped to `0..100` for display. The server may accumulate a higher raw score.
- HASSH is shown only when the session has a real KEX fingerprint.
- Quarantine actions are 1 hour, 24 hours, and an explicit 7-day Azure NSG block.

## 4. Pairing flow

### 4.1 From the web dashboard

1. Open **Settings -> Mobile Alerts**.
2. Set **Sensor API URL** to the sensor origin, normally `https://<sensor-fqdn>` behind Caddy, not the Vercel dashboard URL. The dashboard also defaults this field to the configured sensor URL (`NEXT_PUBLIC_CLOUDSENTINEL_SOCKET_URL` or `CLOUDSENTINEL_ADMIN_API_URL`).
3. Click **Generate Pairing**.
4. The sensor returns a 6-digit code, a pairing token, a server URL, and a QR payload. The challenge expires after **300 seconds**.
5. Show the QR, copy the one-click link, or manually enter the code and token in the app.

### 4.2 QR payload

```json
{
  "v": 1,
  "serverUrl": "https://sensor.example.com",
  "pairingCode": "123456",
  "pairingToken": "short-lived-pairing-token"
}
```

`QrCodeScanner.kt` reads the QR and `PairingScreen.kt` decodes it with `QrPairingPayload`. The pairing token is required; a bare 6-digit code is not enough.

### 4.3 Deep link

```text
cloudsentinel://pair?server=<urlencoded-sensor-url>&code=<code>&token=<pairing-token>
```

`MainActivity` handles the intent when the app has no paired session. Treat the link as a short-lived credential because it contains both the code and the pairing token.

### 4.4 Pairing limits

- Pairing challenge lifetime: 300 seconds.
- Pairing attempts: 10 per client IP per 60 seconds.
- Maximum paired devices: 20.
- The device gets a scoped `cs_mob_*` bearer token. Only a SHA-256 hash is stored on the sensor; the raw token is returned once and stored in Android `EncryptedSharedPreferences`.
- Revoke a device with `DELETE /mobile/devices/{deviceId}`.

## 5. Mobile API

All paths are relative to the sensor admin API. `/mobile/pair` is public but requires the short-lived pairing token. Device routes require the device bearer token; admin routes require the admin token or JWT.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/mobile/pair` | pairing code + token | Exchange a challenge for a device token |
| GET | `/mobile/alerts?limit=50` | device | Recent alerts |
| POST | `/mobile/fcm-token` | device | Update the FCM registration token |
| POST | `/mobile/block-ip` | device | Request a source-IP block through the normal handler |
| POST | `/mobile/policy` | device | Update the mobile alert policy |
| POST | `/mobile/runtime-controls` | device | Change deception level, CONTAINMENT dry-run, or HASSH action |
| GET | `/mobile/dashboard` | device | KPIs, ingress, sensor, events, MTTB, policy |
| POST | `/mobile/exposure` | device | Pause or resume honeypot ingress |
| GET | `/mobile/sessions` | device | Recent attackers grouped by source IP |
| POST | `/mobile/ai-copilot` | device | Sensor-side AI chat |
| GET | `/mobile/config` | admin | Mobile policy and paired devices |
| POST | `/mobile/config` | admin | Update mobile policy |
| POST | `/mobile/pairing-token` | admin | Create a pairing challenge |
| DELETE | `/mobile/devices/{deviceId}` | admin | Revoke a device |
| POST | `/mobile/test-alert` | admin | Send a test alert |

### 5.1 Sessions

`GET /mobile/sessions` fetches the latest 50 session rows from ClickHouse and groups them by source IP. Each item contains:

- `session_count` and `session_count_capped` (true when the 50-row window is saturated).
- Maximum risk across the group, unioned MITRE techniques, and the latest non-empty commands and HASSH.
- Country, ISP, last-seen timestamp, and block state.

This avoids showing the same scanner as 20 duplicate rows. The app's search and filters operate on the grouped list. A raw session id is not exposed; the latest session is the representative.

### 5.2 Dashboard and MTTB

`GET /mobile/dashboard` returns `events_total`, `mttb_seconds`, sensor status, blocked count, top origin, active attackers, ingress state, deception/CONTAINMENT/HASSH settings, and the alert policy.

- `events_total` prefers the ClickHouse truth-summary total, so it survives sensor restarts.
- `mttb_seconds` uses the **same truth-summary average as the web dashboard**, cached for 60 seconds. A failed truth query is retried after 15 seconds. Live CONTAINMENT/metrics values are only a fallback when the truth summary is empty.
- The app formats MTTB in milliseconds (`131.8 ms`) and shows `--` when no block has been measured.

### 5.3 Copilot

`POST /mobile/ai-copilot` passes the prompt and a live sensor context to `chat_with_agent`:

- Sensor status, active connections, events, blocked IPs, MTTB, deception, HASSH, CONTAINMENT mode, SSH ingress, killswitch state, and recent alerts.
- The shared prompt asks for concise SOC-analyst answers, 2 to 4 short paragraphs or bullets, no em or en dashes, no markdown tables or headings, and no repeated question.
- The app shows a thinking bubble while waiting, a Stop control that cancels the request, and renders bold and inline-code markdown.

### 5.4 Block and runtime-control semantics

`POST /mobile/block-ip` validates the IP in the admin API and calls the same block handler used by the dashboard. It does not write an NSG rule directly. The normal CONTAINMENT/Event Grid/host-agent path applies, including allowlist and public-IP checks. A 400/500 response is surfaced as a toast; the app does not claim success.

`POST /mobile/runtime-controls`:

- Persists deception level and HASSH action through the runtime-config store.
- Applies CONTAINMENT dry-run in memory only; it reverts on sensor restart.
- Device tokens are high privilege because they can change defense posture even though they are scoped away from `/admin/*`.

### 5.5 Exposure semantics

`POST /mobile/exposure` calls the same `apply_exposure_toggle` path as the web dashboard. It checks the cooldown, applies the iptables rules for the configured honeypot ingress ports (SSH, HTTP, and DNS), and persists the effective state. It does **not** create an Azure NSG rule directly; on Azure this is the sensor VM's host firewall path, not the NSG automation path. A firewall failure returns `ok: false`; a broken control path returns `503`. The app surfaces the failure instead of assuming the requested state applied. The UI does not show port numbers; it refers to the SSH honeypot.

## 6. Security model

- Release builds set `android:usesCleartextTraffic="false"`; use HTTPS for the sensor API.
- Debug builds allow cleartext for local development only.
- Release builds enable R8 minification and resource shrinking (`isMinifyEnabled`, `isShrinkResources`).
- Device tokens are stored with `EncryptedSharedPreferences` (AES-256-GCM values, AES-256-SIV keys).
- Device tokens are high privilege: `/mobile/block-ip` can block, `/mobile/exposure` can pause ingress, and `/mobile/runtime-controls` can change deception/CONTAINMENT/HASSH posture. Revoke lost devices immediately.
- `android:allowBackup="false"` prevents cloud backup of the session store.
- Android permissions: `INTERNET`, `CAMERA`, `POST_NOTIFICATIONS`, `VIBRATE`.
- Notifications contain attacker IP, country, risk score, event type, and summary. Treat the lock screen as a data exposure surface.
- The FCM payload is data-only; `CloudSentinelMessagingService` builds the local notification.
- `Continue in Dev Preview` is compiled only in debug builds (`BuildConfig.DEBUG`) and cannot access the real API.
- The pairing QR/deep link is a bearer credential for 5 minutes. Do not post it in chat or logs.

## 7. Firebase Cloud Messaging

The app uses FCM HTTP v1. The Firebase project is `cloudsentinel-fyp`; the Android app is `com.cloudsentinel.mobile`.

Required pieces:

1. `mobile-android/app/google-services.json` downloaded from the Firebase console. It is gitignored and is not committed. The Gradle Google Services plugin is applied only when the file exists.
2. Sensor environment:
   - `CLOUDSENTINEL_FCM_PROJECT_ID=cloudsentinel-fyp`
   - `CLOUDSENTINEL_FCM_SERVICE_ACCOUNT=/opt/cloudsentinel/firebase-service-account.json`
   - Optional static override: `CLOUDSENTINEL_FCM_ACCESS_TOKEN` (for tests or a short-lived token).
3. `google-auth` installed in the sensor virtualenv. `mobile_push.py` mints and caches OAuth tokens from the service-account JSON; it refreshes them automatically. The JSON must be readable by the service user and mode `0600`.
4. The app obtains its FCM registration token in `MainActivity` and sends it to `/mobile/fcm-token`. `MainActivity` also re-registers tokens from `onNewToken`.

If the project ID or bearer is missing, `dispatch_alert` records the alert locally in `var/mobile_devices.json` but does not send a push (`local_sync_only`). With a valid service account, a test alert returns `mode: fcm_v1` and `dispatched: 1`.

Verified on 2026-11-30: `hasFcmToken: true`, a test alert dispatched through FCM, and the notification appeared on the paired SM-A305F. Do not commit the service-account JSON or the Google Services API key.

## 8. Build and run

Prerequisites: Android Studio, JDK 17, Android SDK 35, and a reachable sensor admin API. The local build uses JDK 21 in this environment.

```powershell
cd mobile-android
.\gradlew.bat assembleDebug
.\gradlew.bat assembleRelease
```

- Debug APK: `app/build/outputs/apk/debug/app-debug.apk`.
- Signed release APK: `app/build/outputs/apk/release/app-release.apk`.
- Release signing uses the gitignored `keystore.properties` and `keystore/cloudsentinel-release.jks`. Back up both.
- Release builds enable R8 and resource shrinking.
- The signed release and on-device install were verified on a Samsung SM-A305F on 2026-11-30. FCM registration and push delivery were verified on the same device.
- The checked-in `CloudSentinel-SOC-Mobile.apk` is an artifact and may be stale. Rebuild before a demo.

For a phone, pair from the dashboard QR. For an emulator, use a reachable host alias and the debug build; `127.0.0.1` inside the emulator is the emulator itself, not the sensor.

## 9. Backend requirements

- Sensor admin API enabled and reachable from the phone (direct TLS or Caddy on 443).
- `ADMIN_TOKEN` or JWT configured; the dashboard proxies mobile admin calls server-side.
- Dashboard environment: `CLOUDSENTINEL_ADMIN_API_URL`, `CLOUDSENTINEL_ADMIN_TOKEN`.
- For live data, the Redis/ClickHouse pipeline must be healthy; the mobile endpoints fall back to recent alerts when ClickHouse is unavailable.
- For push: `CLOUDSENTINEL_FCM_PROJECT_ID`, `CLOUDSENTINEL_FCM_SERVICE_ACCOUNT`, and `google-auth` in the sensor venv. The optional static `CLOUDSENTINEL_FCM_ACCESS_TOKEN` overrides the service account.
- The Firebase service-account JSON is server-local (`0600`) and must not be committed or copied into the repository.

## 10. Debugging

| Symptom | Check |
|---|---|
| Pairing says invalid or expired | Challenge older than 5 minutes, code/token mismatch, or more than 10 attempts from the same public IP. Generate a new QR. |
| Pairing works but every call returns 401 | Device was revoked or its token is missing/corrupt. Unpair and pair again. |
| `127.0.0.1:8080` fails on a phone | That address is the phone itself. Use the sensor LAN/FQDN URL or the QR payload. Release builds reject cleartext. |
| Dashboard shows devices but the phone is offline | Sensor API URL is wrong, Caddy is not proxying `/mobile/*`, or the phone cannot reach the sensor. |
| No FCM push | `google-services.json` missing, service-account JSON missing or unreadable, `google-auth` missing, project ID wrong, notifications permission denied, or the device has no FCM token. Check the sensor log for `fcm_service_account_failed` or `fcm_send_exception`. Test with Settings -> Mobile Alerts -> Test Alert. |
| FCM says `local_sync_only` | The sensor could not mint a bearer. Check `CLOUDSENTINEL_FCM_PROJECT_ID`, the service-account path, file mode, and BOM/JSON validity. |
| MTTB shows `--` or `0` | The truth summary is empty or ClickHouse is unavailable. Compare `/truth-summary` `metrics.mttb_ms` with `/mobile/dashboard` `mttb_seconds`. |
| Sessions look duplicated | The list is grouped by source IP. One card is one attacker IP; `session_count` shows the number of raw sessions. |
| Alerts list empty | No recent alerts in the mobile state, ClickHouse fallback empty, or alert policy filters everything. |
| Copilot says unavailable | Sensor has no LLM key/provider, budget exhausted, or `litellm` is not installed. Use the web dashboard or configure the LLM path. |
| Copilot stops immediately | The request was cancelled with the Stop control. The user message remains; retry. |
| Killswitch returns 503 or fails | The sensor could not execute the iptables rule: check the API process user, `iptables` path, and permissions. This path does not change the Azure NSG. |
| Android build fails without Firebase | Provide `google-services.json` for FCM, or build without it; the plugin is optional. |

## 11. Known limitations

1. Mobile exposure uses the sensor host firewall (iptables), not the Azure NSG. Use the Azure block path for NSG enforcement.
2. FCM depends on a server-local service-account key. A fresh sensor rebuild must restore the key and the `google-auth` dependency. The static token override expires and is for testing only.
3. No Android instrumentation tests are committed; the Python suite covers the API side. The signed release and one physical-device pass were verified on 2026-11-30.
4. The checked-in `CloudSentinel-SOC-Mobile.apk` is a build artifact; verify its timestamp or rebuild before a demo.
5. `Continue in Dev Preview` is debug-only; it is hidden in release builds.
6. The app has no certificate pinning or offline secure cache beyond the session token.
7. Mobile API behavior depends on sensor reachability; there is no separate mobile backend.
8. Deception and HASSH runtime changes persist; CONTAINMENT dry-run is in-memory and reverts on sensor restart.
9. Some screen composables still exceed the 300-line quality target. Extract sheets, dialogs, and reusable rows as they change.

When these change, update this file and `docs/ARCHITECTURE.md` together.
