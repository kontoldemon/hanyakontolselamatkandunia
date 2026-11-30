---
name: android-compose-quality
description: Enforce clean Jetpack Compose file structure, modular sheets/components, honest network/sensor state, and consistent spacing in CloudSentinel Android.
---

# CloudSentinel Android Compose Code Quality

Apply these rules whenever creating or editing Kotlin/Jetpack Compose files in `mobile-android/`.

## 1. File Size & Modularity
- Keep screen composables under **300 lines**.
- Extract `ModalBottomSheet` contents, `AlertDialog`s, and reusable rows/cards into dedicated files in the same feature package (e.g., `SettingsSheets.kt`, `SettingsComponents.kt`, `WarRoomBlockedSheet.kt`).
- Put cross-screen UI primitives (such as `CloudSentinelTopBar`, `SpotifyBottomNavBar`, `OfflineBanner`) in `ui/components/`.

## 2. Honest Network & Sensor State
- Never display `"Online"`, `"Connected"`, or `"Ingress Active"` when `isSensorReachable == false`.
- Use explicit tri-state handling:
  - `isSensorReachable == false`: show `"Offline"` / `"Sensor Unreachable"` with `RoseCritical` or `AmberWarning`.
  - `isSensorReachable == null && stats == null`: show `"Connecting..."` / `"Checking connection..."` with `TextMutedDark`.
  - `isSensorReachable == true`: show live sensor status.

## 3. Layout & Spacing Consistency
- Use `CloudSentinelTopBar` for all top-level tab screens so headers stay consistent.
- Use `SpotifyBottomNavBar` with horizontal edge inset (`22.dp`) so edge tabs never crowd the bezel.
- Always add at least `10.dp` vertical spacing between top headers and form/search inputs (`OutlinedTextField`).
- Verify every change compiles cleanly with `.\gradlew.bat :app:assembleDebug --no-daemon --console=plain`.
