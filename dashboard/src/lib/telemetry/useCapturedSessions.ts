"use client";

import { useEffect, useMemo, useState } from "react";
import { SESSION_ACTIVE_WINDOW_MS, type CapturedSession, type ThreatLog } from "./types";
import { useLiveThreatLogs } from "./socketClient";
import { useSensorOperations } from "./useDashboardTelemetry";

function toReplayInfoLabel(text: string): string | null {
  const value = (text || "").trim();
  const normalized = value.toLowerCase();
  if (!normalized) {
    return null;
  }
  if (
    normalized.startsWith("[open]") ||
    normalized.startsWith("[close]") ||
    normalized.startsWith("[auth]") ||
    normalized.startsWith("[version]")
  ) {
    return value;
  }
  if (normalized.startsWith("cloudsentinel.session.connect")) {
    return "[OPEN] Session opened";
  }
  if (normalized.startsWith("cloudsentinel.session.closed")) {
    return "[CLOSE] Session closed";
  }
  if (normalized.startsWith("cloudsentinel.client.version")) {
    return "[VERSION] Client banner observed";
  }
  if (
    normalized === "auth-attempt" ||
    normalized.startsWith("cloudsentinel.login.failed") ||
    normalized.startsWith("cloudsentinel.login.success")
  ) {
    return "[AUTH] Authentication event";
  }
  return null;
}

function isReplayNoise(text: string): boolean {
  const value = (text || "").trim().toLowerCase();
  if (toReplayInfoLabel(text)) {
    return false;
  }
  return !value || value.includes("[redacted]");
}

function normalizeReplay(session: CapturedSession): void {
  const cleaned: Array<{ role: "attacker" | "honeypot"; text: string; timestamp?: string }> = [];
  const seen = new Set<string>();
  let lastAttacker = "";

  for (const entry of session.replay ?? []) {
    const rawText = (entry.text || "").trim();
    const text = toReplayInfoLabel(rawText) ?? rawText;
    if (isReplayNoise(text)) {
      continue;
    }
    if (entry.role === "attacker") {
      lastAttacker = text;
    } else if (entry.role === "honeypot" && lastAttacker && text === lastAttacker) {
      continue;
    }
    const isOpen = text.startsWith("[OPEN]");
    const isClose = text.startsWith("[CLOSE]");
    const isAuth = text.startsWith("[AUTH]");
    if (isAuth) {
      const lowerAuth = text.toLowerCase();
      const isSuccess = lowerAuth.includes("login success");
      const isRedacted = lowerAuth.includes("(empty)");
      const authBucket = `auth|${isSuccess ? "ok" : "fail"}`;
      const existingIdx = cleaned.findIndex(
        (c) =>
          c.text.startsWith("[AUTH]") &&
          (c.text.toLowerCase().includes("login success") === isSuccess) &&
          (isRedacted || c.text.toLowerCase().includes("(empty)") || c.text === text),
      );
      if (existingIdx !== -1) {
        // Prefer the non-redacted entry (with real password/detail) over the redacted live stream copy
        if (!isRedacted && cleaned[existingIdx].text.toLowerCase().includes("(empty)")) {
          cleaned[existingIdx] = { role: entry.role, text, timestamp: entry.timestamp };
        }
        seen.add(authBucket);
        continue;
      }
      seen.add(authBucket);
      cleaned.push({ role: entry.role, text, timestamp: entry.timestamp });
      continue;
    }
    const dedupText = isOpen ? "[OPEN]" : isClose ? "[CLOSE]" : text;
    const key = isOpen || isClose ? `${entry.role}|${dedupText}` : `${entry.role}|${text}|${entry.timestamp ?? ""}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    cleaned.push({ role: entry.role, text, timestamp: entry.timestamp });
  }

  session.replay = cleaned;
}

function makeSyntheticSession(sessionId: string, log: ThreatLog): CapturedSession {
  return {
    id: sessionId,
    ip: log.ip,
    country: log.country,
    countryCode: log.country,
    countryName: log.countryName ?? log.country,
    asn: log.asn ?? "",
    isp: log.isp ?? "",
    org: log.org ?? "",
    services: log.services ?? "",
    region: log.region ?? "",
    city: log.city ?? "",
    latitude: log.latitude ? String(log.latitude) : "0",
    longitude: log.longitude ? String(log.longitude) : "0",
    timezone: log.timezone ?? "UTC",
    startTime: log.timestamp,
    duration: "live",
    startedAtEpochMs: log.epochMs,
    firstSeenEpochMs: log.epochMs,
    lastSeenEpochMs: log.epochMs,
    client: log.client ?? "unknown",
    fingerprint: log.hassh ?? "",
    input: [],
    status: "Active",
    sessionCount: 1,
    riskScore: log.riskScore ?? 0,
    containmentAction: log.containmentAction || "none",
    mttbMs: 0,
    blockEffective: log.action === "Blocked",
    mitreTechniques: log.mitreTechniques ?? [],
    replay: [],
    source: "mixed",
  };
}

function applyLiveLog(current: CapturedSession, log: ThreatLog): void {
  if ((!current.asn || current.asn === "N/A") && log.asn) current.asn = log.asn;
  if ((!current.isp || current.isp === "N/A") && log.isp) current.isp = log.isp;
  if ((!current.org || current.org === "N/A") && log.org) current.org = log.org;
  if ((!current.services || current.services === "N/A") && log.services) current.services = log.services;
  if ((!current.region || current.region === "Unknown") && log.region) current.region = log.region;
  if ((!current.city || current.city === "Unknown") && log.city) current.city = log.city;
  if ((!current.latitude || current.latitude === "0") && typeof log.latitude === "number") {
    current.latitude = String(log.latitude);
  }
  if ((!current.longitude || current.longitude === "0") && typeof log.longitude === "number") {
    current.longitude = String(log.longitude);
  }
  if ((!current.timezone || current.timezone === "UTC") && log.timezone) current.timezone = log.timezone;
  if (log.hassh && !current.fingerprint) current.fingerprint = log.hassh;
  if ((!current.client || current.client === "unknown") && log.client && log.client !== "unknown") {
    current.client = log.client;
  }

  const replayInfoLabel = toReplayInfoLabel(log.payload ?? "");
  const lowerPayload = (log.payload ?? "").trim().toLowerCase();
  const isStatelessProbe =
    lowerPayload.startsWith("dns ") ||
    lowerPayload.startsWith("get http") ||
    lowerPayload.startsWith("post http") ||
    lowerPayload.startsWith("put http") ||
    lowerPayload.startsWith("head http");
  const isCloseEvent = isStatelessProbe || lowerPayload.startsWith("cloudsentinel.session.closed");
  const shouldAppendReplay =
    !!log.payload &&
    (log.type === "COMMAND_EXEC" || log.type === "HONEYPOT_RESPONSE" || !!replayInfoLabel);
  if (shouldAppendReplay && log.payload) {
    const role = replayInfoLabel
      ? "honeypot"
      : (log.role ?? (log.type === "HONEYPOT_RESPONSE" ? "honeypot" : "attacker"));
    current.replay = current.replay ?? [];
    // ClickHouse replay stamps are UTC HH:MM:SS.mmm; format live epochs in UTC too
    // so elapsed offsets never jump by +8:00:00 in MYT/UTC+8 browsers.
    const utcStamp =
      log.epochMs > 0
        ? new Date(log.epochMs).toISOString().slice(11, 23)
        : log.timestamp;
    current.replay.push({
      role,
      text: replayInfoLabel ?? log.payload,
      timestamp: utcStamp,
    });
    if (role === "attacker" && log.payload) {
      current.input = current.input ?? [];
      if (!current.input.includes(log.payload)) {
        current.input.push(log.payload);
      }
    }
  }

  if (log.mitreTechniques?.length) {
    current.mitreTechniques = Array.from(
      new Set([...(current.mitreTechniques ?? []), ...log.mitreTechniques]),
    );
  }
  if (log.epochMs >= (current.lastSeenEpochMs ?? 0)) {
    current.status = isCloseEvent ? "Closed" : "Active";
  }
  current.startTime = current.startTime || log.timestamp;
  current.startedAtEpochMs = current.startedAtEpochMs ?? log.epochMs;
  current.firstSeenEpochMs = current.firstSeenEpochMs ?? log.epochMs;
  current.lastSeenEpochMs = Math.max(current.lastSeenEpochMs ?? 0, log.epochMs);
  current.country = current.country || log.country;
  current.countryCode = current.countryCode || log.country;
  current.countryName = current.countryName || log.countryName || log.country;
  current.riskScore = Math.max(current.riskScore ?? 0, log.riskScore ?? 0);
  if (log.containmentAction) {
    current.containmentAction = log.containmentAction;
  } else if (!current.containmentAction) {
    current.containmentAction = "none";
  }
  if (log.action === "Blocked") current.blockEffective = true;
  if (current.blockEffective !== true && current.containmentAction === "iptables_block") {
    current.blockEffective = true;
  }
  if ((current.mttbMs ?? 0) <= 0 && log.timeToBlock) {
    const parsed = Number(log.timeToBlock.replace("ms", ""));
    if (Number.isFinite(parsed) && parsed > 0) {
      current.mttbMs = parsed;
    }
  }
  current.sessionCount = Math.max(current.sessionCount ?? 1, 1);
  current.source = current.source ?? "clickhouse";
}

export function useCapturedSessions() {
  const operations = useSensorOperations();
  const liveLogs = useLiveThreatLogs();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return useMemo(() => {
    const activeCutoffMs = nowMs - SESSION_ACTIVE_WINDOW_MS;
    const grouped = new Map<string, CapturedSession>();
    const sessions = operations?.sensor.sessions.data?.sessions ?? [];

    const liveBySession = new Map<string, ThreatLog[]>();
    for (const log of liveLogs) {
      if (!log.sessionId || !log.ip) continue;
      const list = liveBySession.get(log.sessionId);
      if (list) {
        list.push(log);
      } else {
        liveBySession.set(log.sessionId, [log]);
      }
    }
    for (const list of liveBySession.values()) {
      list.sort((a, b) => a.epochMs - b.epochMs);
    }

    for (const session of sessions) {
      if (!session.ip) {
        continue;
      }
      const backendLastSeen =
        session.lastSeenEpochMs ??
        session.firstSeenEpochMs ??
        session.startedAtEpochMs ??
        0;
      const sessionLogs = session.id ? (liveBySession.get(session.id) ?? []) : [];
      const liveLastSeen = sessionLogs.length ? sessionLogs[sessionLogs.length - 1].epochMs : 0;
      const effectiveLastSeen = Math.max(backendLastSeen, liveLastSeen);
      const incomingStatus = (session.status || "").trim().toLowerCase();
      const forceClosed =
        incomingStatus === "active" &&
        (effectiveLastSeen === 0 || effectiveLastSeen < activeCutoffMs);

      const replayEntries = session.replay ?? [];
      const lastInfoEntry = [...replayEntries].reverse().find((entry) => /^\[(OPEN|CLOSE)\]/i.test(String(entry.text || "")));
      const replayClosed = Boolean(lastInfoEntry && /^\[CLOSE\]/i.test(String(lastInfoEntry.text || "")));

      const key = session.id || `sess-${session.ip}-${session.startedAtEpochMs ?? session.startTime}`;
      const current: CapturedSession = {
        ...session,
        status: forceClosed || replayClosed ? "Closed" : session.status,
        input: [...(session.input ?? [])],
        replay: [...(session.replay ?? [])],
        lastSeenEpochMs: effectiveLastSeen || session.lastSeenEpochMs,
      };
      for (const log of sessionLogs) {
        if (log.epochMs <= backendLastSeen) {
          continue;
        }
        applyLiveLog(current, log);
      }
      normalizeReplay(current);
      current.input = Array.from(new Set(current.input));
      grouped.set(key, current);
    }

    for (const [sessionId, logs] of liveBySession) {
      if (grouped.has(sessionId)) {
        continue;
      }
      if (logs.every((log) => log.epochMs < activeCutoffMs)) {
        continue;
      }
      const current = makeSyntheticSession(sessionId, logs[0]);
      for (const log of logs) {
        applyLiveLog(current, log);
      }
      normalizeReplay(current);
      current.input = Array.from(new Set(current.input));
      grouped.set(sessionId, current);
    }

    return [...grouped.values()]
      .sort((a, b) => (b.lastSeenEpochMs ?? 0) - (a.lastSeenEpochMs ?? 0));
  }, [operations, liveLogs, nowMs]);
}
