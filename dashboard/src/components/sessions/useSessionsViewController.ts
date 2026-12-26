"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useListRef } from "react-window";
import { useCapturedSessions, useLiveThreatLogs, type CapturedSession } from "@/lib/liveEvents";
import { useAgentCommand } from "@/lib/AgentContext";
import type { SessionRowData } from "@/components/sessions/SessionListRow";

const sessionLastSeenMs = (session: CapturedSession) =>
    session.lastSeenEpochMs ??
    session.firstSeenEpochMs ??
    session.startedAtEpochMs ??
    0;

const sessionCreatedMs = (session: CapturedSession) =>
    session.startedAtEpochMs ||
    session.firstSeenEpochMs ||
    session.lastSeenEpochMs ||
    0;

export type SessionFilterStatus = "all" | "active" | "most_attacks" | "least_attacks" | "high_risk";

export function useSessionsViewController() {
    const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
    const [lastSelectedIp, setLastSelectedIp] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [filterStatus, setFilterStatus] = useState<SessionFilterStatus>("all");
    const [blockingIp, setBlockingIp] = useState<string | null>(null);
    const [confirmBlockIp, setConfirmBlockIp] = useState<string | null>(null);
    const [replayMode, setReplayMode] = useState<"attacker" | "both">("both");
    const [nowMs, setNowMs] = useState(() => Date.now());
    const sessions = useCapturedSessions();
    const liveLogs = useLiveThreatLogs();
    const [focusIp, setFocusIp] = useState("");
    const listRef = useListRef(null);
    const listContainerRef = useRef<HTMLDivElement | null>(null);
    const [listHeight, setListHeight] = useState(500);
    const [displayedSessions, setDisplayedSessions] = useState<CapturedSession[]>([]);
    const [currentPage, setCurrentPage] = useState(1);
    const PAGE_SIZE = 15;
    const lastNonEmptySessionsAtRef = useRef(0);
    const lastSelectedSnapshotRef = useRef<CapturedSession | null>(null);
    const mountedAtMsRef = useRef(Date.now());
    const replayCacheRef = useRef<Map<string, NonNullable<CapturedSession["replay"]>>>(new Map());
    const inputCacheRef = useRef<Map<string, NonNullable<CapturedSession["input"]>>>(new Map());

    const filteredSessions = useMemo(() => {
        const byIp = new Map<string, CapturedSession[]>();
        const query = searchQuery.toLowerCase();

        for (const session of sessions) {
            const matches = session.ip.toLowerCase().includes(query) ||
                session.country.toLowerCase().includes(query) ||
                (session.countryName && session.countryName.toLowerCase().includes(query)) ||
                (session.fingerprint && session.fingerprint.toLowerCase().includes(query)) ||
                (session.client && session.client.toLowerCase().includes(query));
            if (!matches) {
                continue;
            }
            const bucket = byIp.get(session.ip);
            if (bucket) {
                bucket.push(session);
            } else {
                byIp.set(session.ip, [session]);
            }
        }

        const isKnownValue = (val?: string) => {
            const v = (val ?? "").trim();
            if (!v) return false;
            const lower = v.toLowerCase();
            return lower !== "unknown" && lower !== "xx" && lower !== "n/a";
        };

        const selected: CapturedSession[] = [];
        for (const ipSessions of byIp.values()) {
            const sorted = [...ipSessions].sort((a, b) => sessionLastSeenMs(b) - sessionLastSeenMs(a));
            const base = filterStatus === "active"
                ? sorted.find((session) => (session.status || "").toLowerCase() === "active")
                : sorted[0];
            if (!base) {
                continue;
            }
            const bestGeo = sorted.find((s) => isKnownValue(s.countryName) || isKnownValue(s.country));
            const bestCity = sorted.find((s) => isKnownValue(s.city));
            const bestNet = sorted.find((s) => isKnownValue(s.org) || isKnownValue(s.isp) || isKnownValue(s.asn));
            const bestFp = sorted.find((s) => isKnownValue(s.fingerprint));
            const bestClient = sorted.find((s) => isKnownValue(s.client));
            const bestReplay = (base.replay && base.replay.length > 0)
                ? base.replay
                : (sorted.find((s) => s.replay && s.replay.length > 0)?.replay ?? []);
            const bestInput = (base.input && base.input.length > 0)
                ? base.input
                : (sorted.find((s) => s.input && s.input.length > 0)?.input ?? []);
            const mergedMitre = Array.from(
                new Set(sorted.flatMap((s) => s.mitreTechniques ?? []).filter(Boolean)),
            );
            const maxRisk = sorted.reduce((acc, s) => Math.max(acc, s.riskScore ?? 0), base.riskScore ?? 0);

            const isStatelessListItem = (items: string[]) =>
                items.length > 0 &&
                items.every((cmd) => {
                    const lower = cmd.trim().toLowerCase();
                    return (
                        lower.startsWith("dns ") ||
                        lower.startsWith("get http") ||
                        lower.startsWith("post http") ||
                        lower.startsWith("put http") ||
                        lower.startsWith("head http")
                    );
                });
            const hasCloseInReplay = bestReplay.some((r) =>
                (r.text || "").trim().toLowerCase().startsWith("[close]"),
            );
            const stateless = isStatelessListItem(bestInput);

            selected.push({
                ...base,
                status: stateless || hasCloseInReplay ? "Closed" : base.status,
                duration: stateless ? "0m 0s" : base.duration,
                country: isKnownValue(base.country) ? base.country : (bestGeo?.country ?? base.country),
                countryName: isKnownValue(base.countryName) ? base.countryName : (bestGeo?.countryName ?? base.countryName),
                city: isKnownValue(base.city) ? base.city : (bestCity?.city ?? base.city),
                org: isKnownValue(base.org) ? base.org : (bestNet?.org ?? base.org),
                isp: isKnownValue(base.isp) ? base.isp : (bestNet?.isp ?? base.isp),
                asn: isKnownValue(base.asn) ? base.asn : (bestNet?.asn ?? base.asn),
                fingerprint: isKnownValue(base.fingerprint) ? base.fingerprint : (bestFp?.fingerprint ?? base.fingerprint),
                client: isKnownValue(base.client) ? base.client : (bestClient?.client ?? base.client),
                riskScore: maxRisk,
                sessionCount: sorted.length,
                input: [...bestInput],
                replay: [...bestReplay],
                mitreTechniques: mergedMitre,
            });
        }

        let result = selected;
        if (filterStatus === "high_risk") {
            result = result.filter((s) => (s.riskScore ?? 0) >= 80);
        }

        if (filterStatus === "most_attacks") {
            return result.sort((a, b) => (b.input?.length ?? 0) - (a.input?.length ?? 0));
        }
        if (filterStatus === "least_attacks") {
            return result.sort((a, b) => (a.input?.length ?? 0) - (b.input?.length ?? 0));
        }

        return result.sort((a, b) => {
            const timeDiff = sessionCreatedMs(b) - sessionCreatedMs(a);
            if (timeDiff !== 0) return timeDiff;
            return a.ip.localeCompare(b.ip);
        });
    }, [sessions, searchQuery, filterStatus]);

    useEffect(() => {
        if (filteredSessions.length > 0) {
            setDisplayedSessions(filteredSessions);
            lastNonEmptySessionsAtRef.current = Date.now();
            return;
        }
        const staleFor = Date.now() - lastNonEmptySessionsAtRef.current;
        if (staleFor > 4000) {
            setDisplayedSessions([]);
        }
    }, [filteredSessions]);

    const totalPages = Math.max(1, Math.ceil(displayedSessions.length / PAGE_SIZE));

    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, filterStatus]);

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const pagedSessions = useMemo(() => {
        const start = (currentPage - 1) * PAGE_SIZE;
        return displayedSessions.slice(start, start + PAGE_SIZE);
    }, [displayedSessions, currentPage]);

    const selectSession = useCallback((session: CapturedSession) => {
        setSelectedSessionId(session.id);
        setLastSelectedIp(session.ip);
        lastSelectedSnapshotRef.current = session;
    }, []);

    useAgentCommand("sessions.search", useCallback((v: string) => setSearchQuery(v), []));
    useAgentCommand("sessions.filter", useCallback((v: string) => setFilterStatus(v as SessionFilterStatus), []));
    useAgentCommand("sessions.select", useCallback((ip: string) => {
        const index = displayedSessions.findIndex((s) => s.ip === ip);
        if (index >= 0) {
            const targetPage = Math.floor(index / PAGE_SIZE) + 1;
            setCurrentPage(targetPage);
            selectSession(displayedSessions[index]);
            const pageRowIndex = index % PAGE_SIZE;
            listRef.current?.scrollToRow({ index: pageRowIndex, align: "center", behavior: "smooth" });
        }
    }, [displayedSessions, selectSession, listRef]));

    const exactMatchDisplayed = selectedSessionId ? displayedSessions.find((s) => s.id === selectedSessionId) : null;
    const exactMatchRaw = selectedSessionId ? sessions.find((s) => s.id === selectedSessionId) : null;
    const selectedByIpDisplayed = lastSelectedIp
        ? displayedSessions
            .filter((s) => s.ip === lastSelectedIp)
            .sort((a, b) => sessionLastSeenMs(b) - sessionLastSeenMs(a))[0] ?? null
        : null;
    const selectedByIpRaw = lastSelectedIp
        ? sessions
            .filter((s) => s.ip === lastSelectedIp)
            .sort((a, b) => sessionLastSeenMs(b) - sessionLastSeenMs(a))[0] ?? null
        : null;
    const selectedSession =
        exactMatchDisplayed ||
        selectedByIpDisplayed ||
        exactMatchRaw ||
        selectedByIpRaw ||
        lastSelectedSnapshotRef.current;

    const selectedSessionLive = useMemo(() => {
        if (!selectedSession) {
            return selectedSession;
        }
        const baseLastSeen = selectedSession.lastSeenEpochMs ?? 0;
        const merged: CapturedSession = {
            ...selectedSession,
            input: [...(selectedSession.input ?? [])],
            replay: [...(selectedSession.replay ?? [])],
        };
        const seenReplay = new Set(
            (merged.replay ?? []).map((entry) => `${entry.role}|${entry.timestamp ?? ""}|${entry.text}`),
        );
        let liveLastSeen = baseLastSeen;
        let latestLiveEpoch = baseLastSeen;
        let latestLiveIsClose = false;

        const hadInitialReplay = (merged.replay?.length ?? 0) > 0;
        for (const log of [...liveLogs].reverse()) {
            const matchesSession = log.sessionId
                ? log.sessionId === selectedSession.id || (!hadInitialReplay && log.ip === selectedSession.ip)
                : log.ip === selectedSession.ip;
            if (!matchesSession || (hadInitialReplay && log.epochMs <= baseLastSeen)) {
                continue;
            }
            if ((!merged.countryName || merged.countryName === "Unknown") && log.country && log.country !== "XX" && log.country !== "Unknown") {
                merged.countryName = log.country;
            }
            if ((!merged.fingerprint) && log.hassh) {
                merged.fingerprint = log.hassh;
            }
            liveLastSeen = Math.max(liveLastSeen, log.epochMs);
            const rawText = (log.payload ?? "").trim();
            if (!rawText || rawText.includes("[redacted]")) {
                continue;
            }
            const lower = rawText.toLowerCase();
            if (log.epochMs > latestLiveEpoch) {
                latestLiveEpoch = log.epochMs;
                const isStatelessProbe =
                    lower.startsWith("dns ") ||
                    lower.startsWith("get http") ||
                    lower.startsWith("post http") ||
                    lower.startsWith("put http") ||
                    lower.startsWith("head http");
                latestLiveIsClose = isStatelessProbe || lower.startsWith("cloudsentinel.session.closed");
            }
            const infoText =
                lower.startsWith("cloudsentinel.session.connect")
                    ? "[OPEN] Session opened"
                    : lower.startsWith("cloudsentinel.session.closed")
                        ? "[CLOSE] Session closed"
                        : lower.startsWith("cloudsentinel.client.version")
                            ? "[VERSION] Client banner observed"
                            : lower === "auth-attempt" || lower.startsWith("cloudsentinel.login.failed") || lower.startsWith("cloudsentinel.login.success")
                                ? "[AUTH] Authentication event"
                                : null;
            const text = infoText ?? rawText;
            const role = infoText ? "honeypot" : (log.role ?? (log.type === "HONEYPOT_RESPONSE" ? "honeypot" : "attacker"));
            // ClickHouse replay stamps are UTC HH:MM:SS.mmm; format live epochs in UTC too
            // so elapsed offsets never jump by +8:00:00 in MYT/UTC+8 browsers.
            const utcStamp = log.epochMs > 0
                ? new Date(log.epochMs).toISOString().slice(11, 23)
                : (log.timestamp ?? "");
            const replayKey = `${role}|${utcStamp}|${text}`;
            const duplicateInfoEvent =
                infoText !== null &&
                (merged.replay ?? []).some((r) =>
                    infoText.startsWith("[CLOSE]")
                        ? r.text.startsWith("[CLOSE]")
                        : infoText.startsWith("[OPEN]")
                            ? r.text.startsWith("[OPEN]")
                            : r.text === text,
                );
            if (!duplicateInfoEvent && !seenReplay.has(replayKey)) {
                seenReplay.add(replayKey);
                merged.replay?.push({ role, text, timestamp: utcStamp });
            }
            if (role === "attacker") {
                merged.input?.push(text);
            }
        }

        if (liveLastSeen > baseLastSeen) {
            merged.lastSeenEpochMs = liveLastSeen;
            merged.status = latestLiveIsClose ? "Closed" : "Active";
        }
        merged.replay = merged.replay ?? [];
        merged.input = Array.from(new Set((merged.input ?? []).filter(Boolean)));
        return merged;
    }, [selectedSession, liveLogs]);

    useEffect(() => {
        if (selectedSession) {
            lastSelectedSnapshotRef.current = selectedSession;
        }
    }, [selectedSession]);

    useEffect(() => {
        const exactMatch = exactMatchDisplayed || exactMatchRaw;
        if (!exactMatch && selectedSession && selectedSessionId !== selectedSession.id) {
            setSelectedSessionId(selectedSession.id);
        }
    }, [exactMatchDisplayed, exactMatchRaw, selectedSession, selectedSessionId]);

    const selectedView = useMemo(() => {
        const base = selectedSessionLive ?? selectedSession;
        if (!base) return base;
        const key = base.id;
        const cachedReplay = replayCacheRef.current.get(key) ?? [];
        const cachedInput = inputCacheRef.current.get(key) ?? [];
        const seenReplay = new Set<string>();
        const replay = [...cachedReplay, ...(base.replay ?? [])].filter((entry) => {
            const entryKey = `${entry.role}|${entry.timestamp ?? ""}|${entry.text}`;
            if (seenReplay.has(entryKey)) {
                return false;
            }
            seenReplay.add(entryKey);
            return true;
        });
        const input = Array.from(new Set([...cachedInput, ...(base.input ?? [])].filter(Boolean)));
        replayCacheRef.current.set(key, replay);
        inputCacheRef.current.set(key, input);
        return { ...base, replay, input };
    }, [selectedSessionLive, selectedSession]);

    useEffect(() => {
        setReplayMode("both");
        replayCacheRef.current.clear();
        inputCacheRef.current.clear();
    }, [selectedSessionId]);

    useEffect(() => {
        const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    useEffect(() => {
        const el = listContainerRef.current;
        if (!el) {
            return;
        }
        const update = () => setListHeight(Math.max(220, el.clientHeight));
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (typeof window === "undefined") {
            return;
        }
        const params = new URLSearchParams(window.location.search);
        const value = params.get("focusIp")?.trim() ?? "";
        setFocusIp(value);
    }, []);

    useEffect(() => {
        if (!focusIp) {
            return;
        }
        setSearchQuery(focusIp);
    }, [focusIp]);

    const hasScrolledFocusRef = useRef(false);

    useEffect(() => {
        if (!focusIp || displayedSessions.length === 0 || hasScrolledFocusRef.current) {
            return;
        }
        const index = displayedSessions.findIndex((session) => session.ip === focusIp);
        if (index >= 0) {
            hasScrolledFocusRef.current = true;
            const targetPage = Math.floor(index / PAGE_SIZE) + 1;
            setCurrentPage(targetPage);
            selectSession(displayedSessions[index]);
            const pageRowIndex = index % PAGE_SIZE;
            listRef.current?.scrollToRow({ index: pageRowIndex, align: "center", behavior: "smooth" });
            setFocusIp("");
            if (typeof window !== "undefined" && window.location.search.includes("focusIp")) {
                const url = new URL(window.location.href);
                url.searchParams.delete("focusIp");
                window.history.replaceState({}, "", url.pathname + (url.search ? `?${url.searchParams.toString()}` : ""));
            }
        }
    }, [focusIp, displayedSessions, selectSession, listRef]);

    async function executeBlockIp(ip: string) {
        setBlockingIp(ip);
        try {
            const response = await fetch("/api/cloudsentinel/block-ip", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ip, ttl: 3600, reason: "manual-dashboard" }),
            });
            const data = await response.json();
            if (!data.ok) {
                window.alert(data.error ?? "Block failed");
            }
        } catch {
            window.alert("Block request failed");
        } finally {
            setBlockingIp(null);
            setConfirmBlockIp(null);
        }
    }

    const rowData: SessionRowData = {
        sessions: pagedSessions,
        selectedSessionId,
        focusIp,
        nowMs,
        searchQuery,
        onSelect: selectSession,
        mountedAtMs: mountedAtMsRef.current,
    };

    const clearSelection = useCallback(() => {
        setSelectedSessionId(null);
        setLastSelectedIp(null);
    }, []);

    return {
        selectedSessionId,
        searchQuery,
        setSearchQuery,
        filterStatus,
        setFilterStatus,
        blockingIp,
        confirmBlockIp,
        setConfirmBlockIp,
        replayMode,
        setReplayMode,
        listRef,
        listContainerRef,
        listHeight,
        displayedSessions,
        pagedSessions,
        currentPage,
        setCurrentPage,
        totalPages,
        selectedView,
        rowData,
        executeBlockIp,
        clearSelection,
    };
}
