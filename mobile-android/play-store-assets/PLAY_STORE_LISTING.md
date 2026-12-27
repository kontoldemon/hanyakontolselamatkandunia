# Google Play Console Listing - CloudSentinel

## Main Store Listing

### App Name
```text
CloudSentinel
```

### Short Description (78 / 80 characters)
```text
Real-time SSH/DNS/HTTP honeypot telemetry, CONTAINMENT alerts, and AI security copilot.
```

### Full Description
```text
CloudSentinel is the mobile companion for monitoring and controlling your CloudSentinel honeypot sensor in real time. Built for security analysts, students, and operators, it connects securely to your self-hosted CloudSentinel backend over HTTPS using QR code pairing.

KEY FEATURES

1. War Room Telemetry
- Monitor live sensor health, total events, active sessions, Mean Time to Block (MTTB), and recent attacker activity at a glance.
- View real-time threat summaries and block status directly from your phone.

2. Captured Sessions
- Inspect attacker sessions grouped by source IP, including risk scores, MITRE ATT&CK technique tags, HASSH fingerprints, and captured commands.
- Filter by High Risk or Blocked IPs and search across captured sessions.

3. CONTAINMENT Alerts & Push Notifications
- Receive instant Firebase Cloud Messaging (FCM) push notifications when high-risk activity or automated blocks occur.
- Review alert severity, MITRE mappings, and trigger manual IP block/unblock actions.

4. AI Security Copilot
- Ask questions about recent attacks, session behavior, and threat indicators using live sensor context.
- Stream concise incident summaries and recommended response steps on the go.

5. Sensor Controls & Security
- Pair with your CloudSentinel dashboard via QR code or manual server configuration.
- Adjust runtime deception level, HASSH policy, and sensor exposure controls directly from Settings.
- Supports Light, Dark, and System themes.

PRIVACY & SECURITY
- All API communication uses HTTPS (cleartext HTTP traffic is disabled).
- Camera permission is optional and used locally only for scanning the pairing QR code.
- No ads, no third-party ad tracking, and no sale of user data.

Note: CloudSentinel requires access to a running CloudSentinel sensor / dashboard instance to display live telemetry.
```

---

## App Content Quick Reference

- **Privacy Policy URL:** `https://cloudsentinel.zis3c.dev/privacy`
- **Developer / Support Email:** `i24107504@student.usas.edu.my`
- **Category:** Tools (or Business / Productivity)
- **Ads:** No, my app does not contain ads.

### App Access (Restricted Functionality Note)
```text
CloudSentinel is a companion app for a self-hosted CloudSentinel honeypot sensor. After opening the app, users pair their device by scanning a QR code generated in their authenticated CloudSentinel web dashboard (or entering the server URL and pairing token). No public guest account is available because the app connects to private security telemetry infrastructure.
```

### Data Safety Summary
- **Data collected:** Device or other IDs (Firebase Cloud Messaging registration token, used solely to deliver push notifications to the paired device).
- **Data encrypted in transit:** Yes (HTTPS enforced with `usesCleartextTraffic="false"`).
- **Data deletion / unlink:** Users can unlink the device at any time from Settings inside the app, which clears local pairing credentials.
- **Camera:** Used locally for QR code scanning during sensor pairing (`android.hardware.camera` is optional; no photos or video are stored or uploaded).
