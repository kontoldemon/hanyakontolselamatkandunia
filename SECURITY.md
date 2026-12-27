# Security Policy

CloudSentinel is a defensive honeypot. Treat all captured attacker input as untrusted.

Last reviewed: 2026-12-14.

## Reporting a vulnerability

Do not open a public issue for a security problem. Contact the repository owner privately with:

- the affected file or component
- steps to reproduce
- impact
- a suggested fix, if known

Do not test against systems you do not own. The local demo and CI are the supported test targets.

## Automated quality gates

| Check | Workflow | Scope | Current result |
|---|---|---|---|
| Unit tests + coverage | `.github/workflows/ci.yml` | Python 3.12, Redis service | 612 passed, 99% coverage gate (CI at `cd495a8`) |
| SQL/static lint | `.github/workflows/ci.yml` | Ruff critical rules | passing |
| CodeQL | `.github/workflows/codeql.yml` | Python + JavaScript/TypeScript, `security-extended` | 0 open alerts (2026-12-14) |
| Python dependency audit | `.github/workflows/security.yml` | `pip-audit -r src/cloudsentinel/requirements.txt` | 0 unignored vulnerabilities; four orjson advisories are documented below |
| Node production audit | `.github/workflows/security.yml` | `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |
| Node full audit | `.github/workflows/security.yml` | `npm audit --audit-level=moderate` | 0 vulnerabilities |
| Bandit | `.github/workflows/security.yml` | Python source, high severity | 0 high-severity findings |
| Secret scan | manual / GitHub | tracked files only | no tracked `.env`, key, or PEM files |

CodeQL results are published under **Security > Code scanning**. Dependency and Bandit reports are uploaded as workflow artifacts.

## Local audit commands

```powershell
# Python dependencies
python -m pip install pip-audit
python -m pip_audit -r src/cloudsentinel/requirements.txt

# Python static analysis
python -m pip install bandit
python -m bandit -r src/cloudsentinel -x src/cloudsentinel/tests -lll

# Dashboard production dependencies
cd dashboard
npm audit --omit=dev --audit-level=high
```

## Accepted risks and triage

- **Honeypot listeners bind to all interfaces by default.** This is intentional for the sensor profile. The local demo overrides it to `127.0.0.1`.
- **Bandit medium findings** cover deliberate honeypot behavior: fake `/tmp` paths, permissive listener defaults, local trusted VFS pickle loading, and parameterized ClickHouse query fragments built from constants. They are reported but do not fail CI. High-severity findings do fail CI.
- **The nested `minimatch` used by `@typescript-eslint/typescript-estree` is pinned to `11.0.10`.** This clears the last dev-only advisory while keeping lint and build passing.
- **orjson 3.13.0 has four advisories with no fixed release yet.** The Security workflow ignores `PYSEC-2026-4403` to `PYSEC-2026-4406`. Remove the ignores once orjson ships a fix.
- **`CLOUDSENTINEL_AUTH_SECRET` is required when auth is enabled.** `load_settings` validates this and refuses to start in production without it.
- **The admin API fails closed.** With no `ADMIN_TOKEN` and no JWT auth, protected endpoints return `503`. Compose also refuses to start without `ADMIN_TOKEN`. `/docs` and `/openapi.json` are disabled unless `CLOUDSENTINEL_ENABLE_DOCS=1`; enable them only for local debugging. `/metrics` requires the admin bearer token; keep the endpoint private and restricted at the proxy.
- **The stream is read-only and should require a token.** Set `STREAM_AUTH_TOKEN` on the sensor and `CLOUDSENTINEL_STREAM_TOKEN` on the dashboard to the same value. The dashboard fetches it from session-gated `/api/cloudsentinel/socket-token`; `NEXT_PUBLIC_CLOUDSENTINEL_SOCKET_TOKEN` remains a legacy fallback that exposes the token in public JavaScript. If the token is empty the stream stays open, so keep it on a private network or behind TLS. Captured passwords are removed before emit; other attacker commands remain visible to connected clients.
- **Mobile devices use a separate scoped credential.** Pairing requires a short-lived code plus token; device tokens are hashed at rest and revokeable. Mobile blocks use the normal block handler. Mobile exposure uses the sensor host iptables path, not the Azure NSG, and fails closed when the command cannot run. Device tokens can change runtime controls: deception level and HASSH action persist, while CONTAINMENT dry-run is in-memory only. Treat device tokens as high-privilege credentials. FCM prefers a server-local service-account JSON and refreshes OAuth tokens with `google-auth`; the static access token is an optional override.
- **Per-session memory is bounded.** CONTAINMENT, HASSH, and connection-limiter maps cap at 10,000 entries; SSH command lines cap at 8 KiB and per-session TTY logs at 1 MB.
- **Dashboard OTP delivery fails closed in production.** A missing `RESEND_API_KEY`/`ADMIN_EMAIL` or a failed email send returns `503`. A dedicated `OTP_SECRET` is required; there is no password or default-secret fallback. The OTP is logged only in development.
- **Firewall actions must remain dry-run until the deployment host is verified.** Production mode requires `CONTAINMENT_FIREWALL_DRY_RUN=false` and a working Event Grid/Function path or host agent.
- **The Azure Function has a custom NSG rule operator role scoped to one NSG.** It validates public, non-allowlisted IPs and creates rules with a TTL; malformed block events are rejected and malformed unblock messages are ignored. A queued unblock skips a rule whose expiry is still in the future, so a stale message cannot delete a renewed block. The storage queue deletes the rule, and a five-minute timer cleanup handles lost queue messages. The Event Grid topic key is stored in Key Vault and copied to the sensor through `load_secrets.sh`.
- **Key Vault public access is disabled.** The sensor reads secrets through a private endpoint and the `privatelink.vaultcore.azure.net` DNS zone linked to the VNet.
- **Redis and ClickHouse use generated passwords on the deployment paths.** NATS is not part of the current pipeline. Keep both services on a private network.

## Dependency policy

- Python and Node dependencies are pinned by lock/constraint files where possible.
- CI installs from `src/cloudsentinel/requirements.txt` and `dashboard/package-lock.json`.
- A new high/critical production vulnerability blocks the security workflow.
- Dependencies with no upstream fix are documented here with the affected scope and a migration plan.
