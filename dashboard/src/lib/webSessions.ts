export type WebSessionRecord = {
  sid: string;
  username: string;
  ip: string;
  user_agent: string;
  created_at_ms: number;
  last_seen_ms: number;
  exp_ms: number;
  current?: boolean;
};

function sensorConfig() {
  const baseUrl = process.env.CLOUDSENTINEL_ADMIN_API_URL?.trim();
  const token = process.env.CLOUDSENTINEL_ADMIN_TOKEN?.trim();
  if (!baseUrl) return null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { baseUrl, headers };
}

export async function registerWebSession(params: {
  sid: string;
  username: string;
  ip: string;
  userAgent: string;
  ttlSeconds?: number;
}): Promise<void> {
  const cfg = sensorConfig();
  if (!cfg) return;
  const now = Date.now();
  const expMs = now + (params.ttlSeconds ?? 60 * 60 * 8) * 1000;
  try {
    await fetch(new URL("/admin/web-sessions", cfg.baseUrl), {
      method: "POST",
      headers: cfg.headers,
      body: JSON.stringify({
        sid: params.sid,
        username: params.username,
        ip: params.ip,
        user_agent: params.userAgent,
        created_at_ms: now,
        last_seen_ms: now,
        exp_ms: expMs,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // Best-effort: login still succeeds if sensor is temporarily offline.
  }
}

export async function isWebSessionRevoked(sid?: string): Promise<boolean> {
  if (!sid) return false;
  const cfg = sensorConfig();
  if (!cfg) return false;
  try {
    const res = await fetch(new URL(`/admin/web-sessions/${encodeURIComponent(sid)}/status`, cfg.baseUrl), {
      method: "GET",
      headers: cfg.headers,
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as { revoked?: boolean };
    return data.revoked === true;
  } catch {
    return false;
  }
}

export async function listWebSessions(): Promise<{ ok: boolean; sessions: WebSessionRecord[]; error?: string }> {
  const cfg = sensorConfig();
  if (!cfg) return { ok: false, sessions: [], error: "CLOUDSENTINEL_ADMIN_API_URL is not configured" };
  try {
    const res = await fetch(new URL("/admin/web-sessions", cfg.baseUrl), {
      method: "GET",
      headers: cfg.headers,
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; sessions?: WebSessionRecord[]; detail?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, sessions: [], error: data.detail ?? res.statusText };
    }
    return { ok: true, sessions: Array.isArray(data.sessions) ? data.sessions : [] };
  } catch (err) {
    return { ok: false, sessions: [], error: err instanceof Error ? err.message : "sensor unreachable" };
  }
}

export async function revokeWebSession(sid: string): Promise<boolean> {
  const cfg = sensorConfig();
  if (!cfg || !sid) return false;
  try {
    const res = await fetch(new URL(`/admin/web-sessions/${encodeURIComponent(sid)}`, cfg.baseUrl), {
      method: "DELETE",
      headers: cfg.headers,
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function revokeOtherWebSessions(keepSid: string): Promise<{ ok: boolean; revoked_count?: number }> {
  const cfg = sensorConfig();
  if (!cfg) return { ok: false };
  try {
    const res = await fetch(new URL("/admin/web-sessions/revoke-others", cfg.baseUrl), {
      method: "POST",
      headers: cfg.headers,
      body: JSON.stringify({ keep_sid: keepSid }),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; revoked_count?: number };
    return { ok: res.ok && Boolean(data.ok), revoked_count: data.revoked_count };
  } catch {
    return { ok: false };
  }
}
