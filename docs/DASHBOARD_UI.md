# Dashboard UI and Live Data

Last updated: 2026-11-30.

This document covers the web dashboard behavior that is not part of the sensor API contract: browser support, mobile layout, live polling, session replay, the AI Copilot, and the threat map. The architecture source of truth remains `docs/ARCHITECTURE.md`.

<p align="center">
  <img src="images/dashboard-war-room.png" alt="CloudSentinel war room" width="720" />
</p>

## Browser support and mobile

- The dashboard uses Next.js 16 and Tailwind CSS v4. Supported browsers are Safari 16.4+, Chrome 111+, and Firefox 128+. Older iOS Safari versions may render only part of the CSS.
- Form controls use a 16px font on screens below 768px, which stops iOS Safari from zooming when a field is focused.
- The app shell uses `dvh` units, safe-area padding, and a bottom padding that clears the mobile navigation plus `env(safe-area-inset-bottom)`.
- Tap targets are 36px to 44px. The mobile bottom navigation is 56px plus the safe area.
- Dropdown menus render through a portal at `z-500` so cards with `overflow-hidden` cannot clip them. The chat panel and modals render above the sidebar.
- Large blurred glow orbs are hidden below the `sm` breakpoint on the landing, sign-in, and status pages. These layers caused poor compositing and stalled animations on iOS Safari.
- Both light and dark themes are supported. Verify a page in both themes after a UI change.
- The UI does not display sensor port numbers. Port details belong in the deployment and architecture docs, not in dashboard copy.

## Live data flow

| Data | Transport | Interval |
|---|---|---|
| Live threat events | Socket.IO `cloudsentinel:event` | push |
| Event fallback | `GET /events` | 3s poll |
| Sensor operations, readiness, metrics, sessions | `GET /operations` | 3s poll, 2s shared cache, in-flight guard |
| Canary decoys | `GET /decoys` | 5s poll |
| Time-series analytics | `GET /analytics` | 10s poll |
| Sessions list and intelligence lists | socket events plus `/operations` | derived from the streams above |

- The operations poll uses a shared request cache so multiple mounted hooks share one request per endpoint.
- Intelligence lists (MITRE techniques, fingerprints, password words, countries, networks) are not capped.
- The sessions list is not capped in the dashboard. Pagination and the virtualized list handle display.
- Analytic chart and table bodies use a 300px viewport with internal scroll. This keeps paired cards visually consistent; the data itself is still uncapped.
- The Intelligence KPI strip includes `Avg MTTB`, the connection-weighted average of session `mttb_ms` values that have a measured block. It shows `--` when no block has a measured time. The value comes from the same session data as Avg Risk and Block Rate.
- The live socket buffers (`socketTelemetryState.recent` and `globalLogs`) are intentionally unbounded. A long-running browser session will grow memory and DOM. Add virtualization or a high safety cap if this becomes a problem.

## Session replay

- The sensor caps replay entries with `_trim_replay_entries`. The default is unlimited. `CLOUDSENTINEL_REPLAY_MAX_ENTRIES` sets a positive cap when one is needed; `0` means unlimited.
- The dashboard no longer slices replay or command input arrays. The line count and line numbers reflect the entries the sensor sends.
- Replay timestamps show elapsed time from the first replay entry: `+0:00`, `+4:01:27`. A label appears only when the elapsed time changes by at least one second. The full sensor timestamp is available in the timestamp tooltip.
- The selected session replay and input cache is keyed by session ID and cleared when the selection changes, so a new session from the same IP does not inherit the old replay.
- Live command events are appended to the session input, so the `(n) ATK` count updates without a refresh.
- "Active Intrusions" on the telemetry page and "Connections" on the War Room use the live metrics gauge `active_sessions` (open SSH connections, including idle sessions), falling back to active session rows or the summary when the metrics endpoint is unavailable. Each session is listed separately in the Sessions view so its replay, commands, and `ATK` count belong to that session only; multiple sessions from one IP are not merged.
- Historical replay, telemetry console history, and old activity rows do not replay their entry animations when a page is opened again.

## AI Copilot

- Clicking or tapping outside the chat panel closes it. Clicking inside the panel does not.
- Closing the panel releases the input focus so the mobile keyboard closes.
- A red unread dot appears when an AI reply arrives while the panel is closed. The dot clears when the panel opens. The badge is uncounted by design.
- The send button is 40px and sits outside the text input. The input has a 40px minimum height so the two align.
- The AI prompt keeps the last six messages. This is intentional and is not a display limit.

## Threat map

- A line is the attack path from the source country to the honeypot.
- Each new event triggers one beam and comet pulse. The beam is not an infinite loop.
- The pulse window is 3 seconds. The source guide line stays highlighted for the 45-second active window.
- The target ripple pulses once per new event. A closed session with no new events shows the guide line only.

## Settings

- Fallback Models is optional. An empty field means no fallback models are configured. The input shows example values as a placeholder.
- The API key field is masked and prefilled from the session-gated LLM config endpoint.

## Performance decisions

- Live buffers and replay are unbounded by request. Use the replay environment cap if a single session is very large.
- Analytics requests up to 20,000 events, which is the sensor events API maximum.
- The operations poll is 3 seconds. Increase the interval if the sensor is under load.
- There is no automated browser test suite. Run the build, eslint on changed files, and manual checks at 320px, 390px, and desktop widths.

## Verification

```powershell
cd dashboard
npm run build
npx eslint src
```

Manual checks after deploy:

1. Sign in and open War Room, Sessions, Intelligence, Telemetry, and Settings.
2. Confirm the live event feed, active intrusion count, ATK counts, replay line count, and telemetry cards update without a refresh.
3. Open a closed session and confirm replay history is static, then open a live session and confirm new commands append.
4. Open and close the AI Copilot by tapping outside, and confirm the red dot appears for a new reply.
5. Check the landing, sign-in, and dashboard at 320px and 390px in Safari, and in both themes.
6. Confirm no port numbers appear in the dashboard UI.
