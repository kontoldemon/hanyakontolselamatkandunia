# CloudSentinel Dashboard

Next.js dashboard for the CloudSentinel SSH honeypot: war room, threat map, sessions, command replay, settings, and the AI analyst panel.

The browser never talks to the sensor directly. Next.js API routes call the sensor admin API with a server-only token.

## Screenshots

| War room | Sessions and replay |
|---|---|
| <img src="../docs/images/dashboard-war-room.png" alt="War room" width="420" /> | <img src="../docs/images/dashboard-sessions.png" alt="Sessions and replay" width="420" /> |

| Intelligence | Copilot |
|---|---|
| <img src="../docs/images/dashboard-intelligence.png" alt="Intelligence" width="420" /> | <img src="../docs/images/dashboard-copilot.png" alt="Copilot" width="420" /> |

<p align="center">
  <img src="../docs/images/dashboard-tour.gif" alt="Dashboard screen tour" width="640" />
</p>

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4.

## Quick start

Requirements: Node.js 20 or newer and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Create `.env.local` with the variables below before signing in. It is gitignored.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run qa:truth` | Dashboard truth audit |
| `npm run qa:truth:sensor` | Sensor truth audit |
| `npm run qa:truth:full` | Full truth audit |

## Environment

Create `.env.local` with the values below. Do not commit it.

| Variable | Purpose |
|---|---|
| `CLOUDSENTINEL_ADMIN_API_URL` | Admin API base URL. Required; routes return `503` when missing. |
| `CLOUDSENTINEL_ADMIN_TOKEN` | Bearer token for the admin API. Required; routes return `503` when missing. |
| `NEXT_PUBLIC_CLOUDSENTINEL_SOCKET_URL` | Socket.io stream URL |
| `DASHBOARD_USERNAME` | Dashboard login user |
| `DASHBOARD_PASSWORD` | Dashboard login password |
| `DASHBOARD_AUTH_SECRET` | HMAC secret for the session cookie |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile site key |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret key. Required in production; the test key is only allowed in development. |
| `RESEND_API_KEY` | Email provider key for OTP delivery. Required in production. |
| `ADMIN_EMAIL` | Destination for the OTP email. Required in production. |
| `OTP_SECRET` | HMAC secret for the OTP hash |
| `NEXT_PUBLIC_CLOUDSENTINEL_SOCKET_TOKEN` | Legacy stream token fallback. Prefer the session-gated `/api/cloudsentinel/socket-token` route. |

The admin token is privileged. Keep it in the Vercel environment, never in the repository.

## Behavior

- Live events use Socket.IO with a 3 second `/events` poll as fallback.
- `/operations` polls every 3 seconds, `/decoys` every 5 seconds, and the time-series chart every 10 seconds.
- Session replay and command input are not capped in the dashboard. The sensor cap is `CLOUDSENTINEL_REPLAY_MAX_ENTRIES` (`0` means unlimited).
- Large blurred glow orbs are hidden below the `sm` breakpoint so iOS Safari does not stall on compositing.
- Replay timestamps are elapsed (`+0:00`, `+4:01:27`), not wall-clock sensor time.
- The AI Copilot closes on an outside tap, shows a red unread dot for a reply that arrives while closed, and keeps the last six prompt messages.

See [../docs/DASHBOARD_UI.md](../docs/DASHBOARD_UI.md) for the full behavior and verification checklist.

## Auth flow

1. The user submits username, password, and a Turnstile token.
2. The server checks the credentials and sends a six-digit OTP to `ADMIN_EMAIL`.
3. The OTP hash is stored in an HttpOnly cookie.
4. The user submits the OTP, and the server sets an HMAC-signed session cookie.

See [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) for the known auth gaps.

## Verification

```bash
npm run lint
npm run build
```

Both commands must pass before deploying.

## Deploy

```bash
vercel deploy --prod --yes
```

Set the same environment variables in the Vercel project settings.

## Documentation

- [Dashboard UI and behavior](../docs/DASHBOARD_UI.md)
- [System architecture](../docs/ARCHITECTURE.md)
- [Deployment runbook](../docs/DEPLOY.md)
- [Documentation index](../docs/INDEX.md)
