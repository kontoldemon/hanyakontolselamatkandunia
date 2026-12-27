# CloudSentinel Android Companion

Native Android SOC companion built with Kotlin, Jetpack Compose (Material 3), Retrofit/OkHttp, kotlinx.serialization, CameraX/ML Kit, and Firebase Cloud Messaging.

Package: `com.cloudsentinel.mobile`. Min SDK 26, target and compile SDK 35, JDK 17.

Full contract: [../docs/MOBILE.md](../docs/MOBILE.md). System architecture: [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md). Dashboard UI: [../docs/DASHBOARD_UI.md](../docs/DASHBOARD_UI.md).

## Features

- Mini war room: connections, MTTB, MITRE count, blocked IPs, top origin, sensor reachability, and SSH honeypot ingress control.
- Sessions tab: latest attackers grouped by IP, search and risk filters, session counts, HASSH, and captured commands.
- Threat alert feed with a block action and honest failure feedback.
- Session and forensics inspector with risk, MITRE, HASSH, captured commands, and timed block actions.
- Settings for alert policy, sensor defense (deception, CONTAINMENT dry-run, HASSH), gateway, appearance, and unpair.
- Sensor-side AI copilot with live context, thinking indicator, stop control, and markdown rendering.
- Light, Dark, and System themes with adaptive system-bar icons.
- FCM push with a `[Block IP]` notification action.
- QR, one-click deep link, or manual pairing.

## Screenshots

<p align="center">
  <img src="../docs/images/android-tour.gif" alt="Android screen tour" width="300" />
</p>

| War room | Sessions | Alerts |
|---|---|---|
| <img src="play-store-assets/screenshots/01-war-room.png" alt="War room" width="220" /> | <img src="play-store-assets/screenshots/02-sessions.png" alt="Sessions" width="220" /> | <img src="play-store-assets/screenshots/03-alerts.png" alt="Alerts" width="220" /> |

## Requirements

- JDK 17.
- Android SDK 35.
- A reachable sensor admin API for live data.
- `mobile-android/app/google-services.json` for FCM. It is gitignored.

## Build

```powershell
cd mobile-android
.\gradlew.bat assembleDebug
.\gradlew.bat assembleRelease
```

- Debug APK: `app/build/outputs/apk/debug/app-debug.apk`.
- Signed release APK: `app/build/outputs/apk/release/app-release.apk`.
- Release builds enable R8 minification and resource shrinking.
- Release builds reject cleartext traffic (`android:usesCleartextTraffic="false"`). Only the debug manifest permits HTTP.
- A local `CloudSentinel-SOC-Mobile.apk` may be stale; rebuild before a demo.
- `local.properties`, signing keys, and `google-services.json` stay untracked.

## Backend

The app talks to the sensor admin API, not directly to ClickHouse, Redis, or Azure.

Required on the sensor:

- Reachable admin API, normally `https://<sensor-fqdn>` behind Caddy.
- `ADMIN_TOKEN` or JWT auth configured.
- Mobile pairing challenge generated from the web dashboard.

For FCM:

- `mobile-android/app/google-services.json` from the Firebase project (`cloudsentinel-fyp`).
- Sensor environment: `CLOUDSENTINEL_FCM_PROJECT_ID`, `CLOUDSENTINEL_FCM_SERVICE_ACCOUNT`.
- `google-auth` installed in the sensor environment. `mobile_push.py` mints and refreshes OAuth tokens from the service-account JSON.
- The service-account JSON is server-local (`0600`) and must not be committed. `CLOUDSENTINEL_FCM_ACCESS_TOKEN` remains an optional static override for tests.

## Pairing

1. In the web dashboard, open **Settings -> Mobile Alerts**.
2. Set **Sensor API URL** to the sensor origin, not the Vercel URL.
3. Click **Generate Pairing**.
4. Scan the QR, open the `cloudsentinel://pair?...` link, or enter the six-digit code and pairing token manually.

The challenge lasts 5 minutes. Pairing is rate-limited to 10 attempts per minute per IP. The device receives a scoped `cs_mob_*` token stored with `EncryptedSharedPreferences`; revoke it from the dashboard when lost.

## Limitations

- **Exposure uses the host firewall.** `POST /mobile/exposure` runs the same iptables toggle as the web dashboard. It does not create an Azure NSG rule. A failed command returns `ok: false`; a broken control path returns `503`.
- **Device tokens are high privilege.** They can block IPs, pause ingress, and change deception, CONTAINMENT, and HASSH controls. Deception and HASSH persist; CONTAINMENT dry-run reverts on sensor restart. Revoke lost devices immediately.
- **FCM depends on a server-local service-account key.** A fresh sensor rebuild must restore the key and `google-auth`. The static access-token override expires and is for testing only.
- **Dev Preview** is debug-only (`BuildConfig.DEBUG`), creates a fake local session (`cs_mob_dev_bypass`), and cannot read the real API.
- No Android instrumentation tests are committed; the Python suite covers the API side.
- Copilot depends on the sensor LLM configuration and can return `AI assistant unavailable on sensor`.
- Some screens remain larger than the 300-line quality target and are split as they change.

## Verification

- `.\gradlew.bat assembleDebug` and `.\gradlew.bat assembleRelease` must pass.
- The signed release was installed and exercised on a Samsung SM-A305F on 2026-11-30.
- FCM registration and push delivery were verified on the same device.

## Documentation

- [Mobile contract and troubleshooting](../docs/MOBILE.md)
- [System architecture](../docs/ARCHITECTURE.md)
- [Dashboard UI](../docs/DASHBOARD_UI.md)
- [Documentation index](../docs/INDEX.md)
