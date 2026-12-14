# CloudSentinel

[![CloudSentinel CI](https://github.com/kontoldemon/hanyakontolselamatkandunia/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kontoldemon/hanyakontolselamatkandunia/actions/workflows/ci.yml)
[![Security Audit](https://github.com/kontoldemon/hanyakontolselamatkandunia/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/kontoldemon/hanyakontolselamatkandunia/actions/workflows/security.yml)
[![CodeQL](https://github.com/kontoldemon/hanyakontolselamatkandunia/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/kontoldemon/hanyakontolselamatkandunia/actions/workflows/codeql.yml)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776AB)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)

**SSH honeypot and event-driven SOAR for Microsoft Azure.** CloudSentinel records attacker sessions, fingerprints SSH clients with HASSH, maps commands to MITRE ATT&CK, scores risk, and blocks high-risk sources through Azure NSG rules or a local host firewall.

> CloudSentinel is a defensive honeypot. Use it only on systems and networks you own or are authorized to test. See [SECURITY.md](SECURITY.md).

<p align="center">
  <img src="mobile-android/play-store-assets/feature-graphic-1024x500.png" alt="CloudSentinel: deception honeypot and autonomous SOAR" width="720" />
</p>

Last verified: 2026-12-14.

## Project status

| Area | State |
|---|---|
| Azure target | Implemented: sensor VM, private ClickHouse, Event Grid, Azure Function, NSG rules, Key Vault, Blob backups |
| Azure deployment | Live single-node pilot in `cloudsentinel-rg`, `eastasia`; both VMs auto-shutdown at 23:00 MYT and stay off until started |
| Dashboard | Live at `https://cloudsentinel.zis3c.dev` (HTTP 200 verified 2026-12-14) |
| Android companion | Debug and signed release builds; signed APK installed on a Samsung SM-A305F with FCM verified 2026-11-30 |
| Legacy DigitalOcean | Retired; do not deploy new instances |
| Live public sensor | Reachable when the VMs are allocated; offline after the nightly auto-shutdown |
| CI | Green on `cd495a8`: Python tests, dashboard build, Docker build, CodeQL, and Security Audit |

"Live" means a real public Azure deployment that receives attacker traffic. It is a single-node pilot, not a high-availability production service.

## Stack

| Layer | Technology |
|---|---|
| Sensor | Python 3.12, AsyncSSH, FastAPI |
| Detection | HASSH, JA4S-style signals, MITRE ATT&CK, IsolationForest |
| Data | Redis Streams, ClickHouse, Azure Blob Storage |
| Dashboard | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Mobile | Kotlin, Jetpack Compose, Firebase Cloud Messaging |
| Cloud | Azure VMs, NSG, Event Grid, Azure Functions, Key Vault, Bicep |
| Quality gates | pytest, ruff, bandit, CodeQL, npm audit, pip-audit |

## What it does

- Captures SSH attacker sessions and command history in a deceptive VFS.
- Fingerprints clients with HASSH and JA4S-style signals and enriches public IPs.
- Scores events, maps commands to MITRE ATT&CK, and applies SOAR policy.
- Blocks risky IPs through Azure Event Grid, Azure Functions, and NSG rules, or the local host agent.
- Streams telemetry to a Next.js war room and a Kotlin/Compose Android companion.
- Keeps ClickHouse analytics, Redis buffering, Blob backups, and Key Vault secrets in one Azure design.

## Screenshots

Live honeypot screenshots. IP addresses are public attack sources.

| War room | Sessions and replay |
|---|---|
| ![War room](docs/images/dashboard-war-room.png) | ![Sessions and replay](docs/images/dashboard-sessions.png) |

| Intelligence | Copilot |
|---|---|
| ![Intelligence](docs/images/dashboard-intelligence.png) | ![Copilot](docs/images/dashboard-copilot.png) |

<p align="center">
  <img src="docs/images/dashboard-tour.gif" alt="Dashboard screen tour" width="720" />
  <br />
  <sub>Dashboard screen tour</sub>
</p>

<p align="center">
  <img src="docs/images/android-tour.gif" alt="Android screen tour" width="320" />
  <br />
  <sub>Android screen tour</sub>
</p>

## Architecture at a glance

```text
Internet
  -> Azure public IP + NSG
       :22 public, :2222 public, :8081 public, :53/udp public,
       :80/:443 admin, :22222 admin CIDR
  -> sensor VM
       -> SSH honeypot :2222, HTTP honeypot :8081, DNS honeypot :53 -> :5353
       -> HASSH + GeoIP + MITRE + risk score
       -> SOAR decision
            -> Event Grid -> Azure Function -> NSG deny rule with TTL
            -> Redis Stream -> private ClickHouse VM
            -> Socket.io -> Vercel dashboard
            -> FCM -> Android companion

Dashboard / Android
  -> sensor admin API (token/JWT; scoped mobile device token)
```

Detailed trust boundaries, control planes, and known gaps: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

### Local demo

```powershell
.\scripts\run_local.ps1
```

The local demo binds to `127.0.0.1` and runs SOAR in dry-run mode.

| Service | URL |
|---|---|
| SSH honeypot | `localhost:2222` |
| Admin API | `http://127.0.0.1:8080/healthz` |
| Live stream | `http://127.0.0.1:3001` |
| Dashboard | see [docs/LOCAL_DEMO.md](docs/LOCAL_DEMO.md) |

For the Docker demo, set `ADMIN_TOKEN` in `src/cloudsentinel/.env` and use the same value in `dashboard/.env.local`. The admin API refuses requests when no token is configured. Full steps: [docs/LOCAL_DEMO.md](docs/LOCAL_DEMO.md).

### Tests and builds

Run from the repository root unless noted.

```powershell
$env:PYTHONPATH="src"
python -m pytest src/cloudsentinel/tests -q

cd dashboard
npm run lint
npm run build

cd ..\mobile-android
.\gradlew.bat assembleDebug
```

The Python gate enforces 99% coverage. CI runs 612 tests with Redis; the local suite collects 614 (612 passed, 2 skipped). Android debug and signed release builds are documented in [docs/MOBILE.md](docs/MOBILE.md).

## Repository layout

```text
src/cloudsentinel/     Sensor, SSH/VFS, detection, SOAR, pipeline, admin API, mobile backend
dashboard/             Next.js war room, settings, telemetry, auth, API proxies
mobile-android/        Kotlin/Compose SOC companion, pairing, FCM, forensics
azure/function/        NSG block/unblock Function
infra/                 Azure Bicep and cloud-init
deploy/                Service unit, backups, Prometheus, nginx
docs/                  Architecture, mobile, deployment, local demo, QA runbooks
artifacts/             MTTB, concurrency, MITRE coverage, phase validation evidence
```

## Documentation

| Need | Read |
|---|---|
| Document index | [docs/INDEX.md](docs/INDEX.md) |
| Architecture and trust boundaries | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Dashboard UI, live polling, replay, mobile Safari | [docs/DASHBOARD_UI.md](docs/DASHBOARD_UI.md) |
| Android companion, pairing, FCM, debugging | [docs/MOBILE.md](docs/MOBILE.md) |
| Azure deployment | [docs/DEPLOY.md](docs/DEPLOY.md) |
| Zero-cost local demo | [docs/LOCAL_DEMO.md](docs/LOCAL_DEMO.md) |
| ClickHouse truth checks | [docs/CLICKHOUSE_TRUTH_QA.md](docs/CLICKHOUSE_TRUTH_QA.md) |
| Security policy and accepted risks | [SECURITY.md](SECURITY.md) |
| Sensor code map | [src/cloudsentinel/PROJECT_STRUCTURE.md](src/cloudsentinel/PROJECT_STRUCTURE.md) |
| Dashboard setup | [dashboard/README.md](dashboard/README.md) |
| Android quick start | [mobile-android/README.md](mobile-android/README.md) |
| Azure infrastructure | [infra/main.bicep](infra/main.bicep) |
| Azure Function | [azure/function/](azure/function/) |
| Measured evidence | [artifacts/](artifacts/) |

## Security posture

- Honeypot credentials are accepted on purpose; the sensor is not a production SSH server.
- The admin API fails closed with `503` when neither `ADMIN_TOKEN` nor JWT auth is configured. `/metrics` requires the admin token, and `/docs` plus `/openapi.json` are disabled unless `CLOUDSENTINEL_ENABLE_DOCS=1`.
- Dashboard login requires a dedicated `OTP_SECRET`; there is no password or default-secret fallback.
- The live stream removes captured passwords. Set `STREAM_AUTH_TOKEN` on the sensor and the matching dashboard token; an empty token leaves the stream open.
- Mobile device tokens are scoped, hashed at rest, revocable, and treated as high-privilege credentials. Mobile exposure uses host iptables, not the Azure NSG.
- The Azure Function handles public, non-allowlisted IPs only, creates NSG deny rules with a TTL, skips stale unblocks, and cleans up expired rules.
- Secrets stay in Azure Key Vault, Vault/Infisical, or the environment. Never commit `.env`, `.vercel/`, tokens, or private keys.
- The LLM path is optional; prompts are best-effort redacted and rate-limited. Use `LLM_PROVIDER=mock` when commands must not leave the host.

Full policy, reporting steps, and accepted risks: [SECURITY.md](SECURITY.md).

## Evidence

| Metric | Result |
|---|---|
| MTTB, local dry-run | Median `0.962 ms`, p95 `1.5 ms` |
| Concurrency, local dry-run | p95 below `1000 ms` up to `600` events |
| MITRE coverage | `20` catalogued, `17` mapped from commands |
| Phase 1 validation | SSH, management SSH, stream, Redis PASS |
| Azure live block path | Event Grid -> Function -> NSG deny rule verified; timer cleanup removed the expired rule |
| Azure live manual block | MTTB `117.35 ms` (sensor-side publish) |
| Public honeypot checks | DNS, HTTP, and SSH checks passed; real HASSH captured from an SSH scan |

Sources: [artifacts/mttb-benchmark.md](artifacts/mttb-benchmark.md), [artifacts/mttb-concurrency-threshold.md](artifacts/mttb-concurrency-threshold.md), [artifacts/ttp-coverage.md](artifacts/ttp-coverage.md), [artifacts/phase1-validation.md](artifacts/phase1-validation.md).

The `0.86 s` MTTB in the literature is from Chin et al. (2025), not a result of this project.

## Deploy

```bash
az group create --name cloudsentinel-rg --location eastasia
az deployment group create \
  --resource-group cloudsentinel-rg \
  --template-file infra/main.bicep \
  --parameters adminIpCidr="<your-ip>/32" adminSshPublicKey="<public-key>" \
      sensorVmSize="Standard_B2als_v2" clickHouseVmSize="Standard_B2als_v2"
```

Full steps, Key Vault and Event Grid wiring, and verification: [docs/DEPLOY.md](docs/DEPLOY.md).

## Academic material

The FYP report and slides are kept locally under `docs/working-paper/` and are gitignored. They are not part of the published repository.
