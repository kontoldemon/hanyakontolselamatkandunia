"use client";

import { useCallback, useEffect, useState } from "react";
import { Globe, Laptop, RefreshCw, Smartphone, Trash2 } from "lucide-react";
import { formatSeenTime } from "@/components/sessions/SessionListRow";

type WebSessionItem = {
    sid: string;
    username: string;
    ip: string;
    user_agent: string;
    created_at_ms: number;
    last_seen_ms: number;
    exp_ms: number;
    current?: boolean;
};

function parseDeviceLabel(ua: string): { label: string; mobile: boolean } {
    const lower = ua.toLowerCase();
    const mobile = /iphone|ipad|android|mobile/.test(lower);
    const browser = lower.includes("edg/")
        ? "Edge"
        : lower.includes("chrome/") && !lower.includes("edg/")
            ? "Chrome"
            : lower.includes("firefox/")
                ? "Firefox"
                : lower.includes("safari/") && !lower.includes("chrome/")
                    ? "Safari"
                    : "Browser";
    const os = lower.includes("iphone")
        ? "iPhone"
        : lower.includes("ipad")
            ? "iPad"
            : lower.includes("android")
                ? "Android"
                : lower.includes("windows")
                    ? "Windows"
                    : lower.includes("mac os") || lower.includes("macintosh")
                        ? "macOS"
                        : lower.includes("linux")
                            ? "Linux"
                            : "Unknown OS";
    return { label: `${browser} on ${os}`, mobile };
}

export default function WebSessionsSection({ onNotify }: { onNotify?: (msg: string) => void }) {
    const [sessions, setSessions] = useState<WebSessionItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<string | null>(null);

    const fetchSessions = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/auth/sessions", { cache: "no-store" });
            const data = await res.json();
            if (data?.ok && Array.isArray(data.sessions)) {
                setSessions(data.sessions);
            }
        } catch {
            // Keep existing list on transient error
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchSessions();
    }, [fetchSessions]);

    const handleRevoke = async (item: WebSessionItem) => {
        setBusyId(item.sid);
        try {
            const res = await fetch(`/api/auth/sessions?sid=${encodeURIComponent(item.sid)}`, {
                method: "DELETE",
            });
            const data = await res.json();
            if (data?.ok) {
                if (item.current) {
                    window.location.href = "/signin";
                    return;
                }
                setSessions((prev) => prev.filter((s) => s.sid !== item.sid));
                onNotify?.("Web session revoked.");
            } else {
                onNotify?.(`Revoke failed: ${data?.error ?? "sensor unreachable"}`);
            }
        } catch {
            onNotify?.("Revoke failed: sensor unreachable");
        } finally {
            setBusyId(null);
        }
    };

    const handleRevokeOthers = async () => {
        setBusyId("others");
        try {
            const res = await fetch("/api/auth/sessions?mode=others", { method: "DELETE" });
            const data = await res.json();
            if (data?.ok) {
                setSessions((prev) => prev.filter((s) => s.current));
                onNotify?.("All other web sessions signed out.");
            } else {
                onNotify?.("Failed to revoke other sessions.");
            }
        } catch {
            onNotify?.("Failed to revoke other sessions.");
        } finally {
            setBusyId(null);
        }
    };

    const otherCount = sessions.filter((s) => !s.current).length;

    return (
        <div className="space-y-3.5 animate-in fade-in duration-200">
            <div className="bg-white dark:bg-[#0a0a0a] rounded-xl border border-slate-200 dark:border-white/5 shadow-xs overflow-hidden">
                <div className="px-4 py-2.5 sm:px-5 border-b border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.015] flex items-center justify-between gap-2">
                    <h3 className="font-display font-semibold text-xs tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                        <Globe size={14} className="text-blue-500" /> Web Dashboard Sessions
                    </h3>
                    <div className="flex items-center gap-2 shrink-0">
                        {otherCount > 0 && (
                            <button
                                type="button"
                                onClick={handleRevokeOthers}
                                disabled={busyId === "others"}
                                className="h-9 sm:h-7.5 inline-flex items-center gap-1.5 px-3 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                            >
                                {busyId === "others" ? "Revoking..." : "Revoke Others"}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={fetchSessions}
                            disabled={loading}
                            aria-label="Refresh web sessions"
                            className="h-9 w-9 sm:h-7.5 sm:w-7.5 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition cursor-pointer"
                        >
                            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
                        </button>
                    </div>
                </div>

                <div className="px-4 py-2.5 sm:px-5">
                    <div className="flex items-center gap-2 py-1">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <Laptop size={13} className="text-slate-500" /> Active Browser Sessions
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10">
                            {sessions.length} Registered
                        </span>
                    </div>

                    {sessions.length === 0 ? (
                        <div className="py-2 text-xs text-slate-400">
                            {loading ? "Loading active web sessions..." : "No active web sessions registered yet."}
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100 dark:divide-white/5 mt-1">
                            {sessions.map((item) => {
                                const { label, mobile } = parseDeviceLabel(item.user_agent || "");
                                const Icon = mobile ? Smartphone : Laptop;
                                return (
                                    <div
                                        key={item.sid}
                                        className="py-2 flex items-center justify-between gap-3"
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div
                                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                                    item.current
                                                        ? "bg-emerald-500/10 text-emerald-500"
                                                        : "bg-blue-500/10 text-blue-500"
                                                }`}
                                            >
                                                <Icon size={14} />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                                                        {label}
                                                    </span>
                                                    {item.current && (
                                                        <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                                                            This session
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[9.5px] font-mono text-slate-400 truncate" title={item.sid}>
                                                    {item.ip} · {formatSeenTime(item.created_at_ms)}
                                                </div>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => void handleRevoke(item)}
                                            disabled={busyId === item.sid}
                                            className="flex h-9 w-9 items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded-md transition cursor-pointer shrink-0 disabled:opacity-50"
                                            title={item.current ? "Sign out this session" : "Revoke session"}
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
