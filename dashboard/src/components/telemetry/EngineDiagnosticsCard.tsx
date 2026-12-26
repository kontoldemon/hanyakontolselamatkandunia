"use client";

import { Cpu, Gauge, Shield, Terminal, Zap } from "lucide-react";
import type { SensorOperations } from "@/lib/liveEvents";
import StatusDotHover from "@/components/ui/StatusDotHover";

interface EngineDiagnosticsCardProps {
    operations: SensorOperations | null;
    summaryMttbMs?: number;
}

export default function EngineDiagnosticsCard({ operations, summaryMttbMs = 0 }: EngineDiagnosticsCardProps) {
    const metrics = (operations?.sensor?.metrics?.data ?? {}) as Record<string, unknown>;

    const runtimeMttbMs = typeof metrics.mttb_ms === "number" ? metrics.mttb_ms : 0;
    const mttbMs = summaryMttbMs > 0 ? summaryMttbMs : runtimeMttbMs;
    const sessionRows = operations?.sensor?.sessions?.data?.sessions ?? [];
    const sessionsOk = operations?.sensor?.sessions?.ok === true;
    const gaugeActiveSessions =
        typeof metrics.active_sessions === "number" ? metrics.active_sessions : null;
    const activeSessionRows = sessionsOk
        ? sessionRows.filter((session) => (session.status || "").toLowerCase() === "active").length
        : 0;
    const activeIntrusions = gaugeActiveSessions ?? activeSessionRows;
    const activeSessions = activeIntrusions;
    const totalConnections = typeof metrics.total_connections === "number" ? metrics.total_connections : 0;
    const totalAuthFailures = typeof metrics.total_auth_failures === "number" ? metrics.total_auth_failures : 0;
    const totalAuthSuccesses = typeof metrics.total_auth_successes === "number" ? metrics.total_auth_successes : 0;
    const totalCommands = typeof metrics.total_commands === "number" ? metrics.total_commands : 0;
    const totalBlocks = typeof metrics.total_blocks === "number" ? metrics.total_blocks : 0;
    const blockedIpsCurrent = typeof metrics.blocked_ips_current === "number" ? metrics.blocked_ips_current : 0;
    const uptimeSeconds = typeof metrics.uptime_seconds === "number" ? metrics.uptime_seconds : 0;

    const formatUptime = (sec: number) => {
        if (sec <= 0) return "Starting up";
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = Math.floor(sec % 60);
        if (h > 0) return `${h}h ${m}m uptime`;
        if (m > 0) return `${m}m ${s}s uptime`;
        return `${s}s uptime`;
    };

    return (
        <div className="bg-white dark:bg-[#0a0a0a] rounded-xl border border-slate-200 dark:border-white/5 shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 sm:px-5 border-b border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.015] flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-semibold text-xs tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                    <Gauge size={14} className="text-emerald-500" /> Containment Engine &amp; Performance Telemetry
                </h3>
                <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                    {formatUptime(uptimeSeconds)}
                </span>
            </div>

            <div className="p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {/* 1. MTTB Metric */}
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
                        <span className="flex items-center gap-1.5">
                            <Zap size={13} className="text-emerald-500" /> Mean-Time-To-Block
                        </span>
                        <StatusDotHover
                            tone={mttbMs > 0 ? "green" : "yellow"}
                            title="Mean-Time-To-Block"
                            statusLabel={mttbMs > 0 ? "Measured" : "Idle"}
                            description={
                                mttbMs > 0
                                    ? `Sensor-side mean latency from detection to block event publication (${mttbMs.toFixed(2)} ms).`
                                    : "Waiting for automated block events to calculate sensor-side MTTB."
                            }
                        />
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-mono font-bold text-slate-900 dark:text-white tracking-tight">
                            {mttbMs > 0 ? `${mttbMs.toFixed(2)}ms` : "--"}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                            {mttbMs > 0 ? "netfilter" : "idle"}
                        </span>
                    </div>
                </div>

                {/* 2. Active Sessions & Connections */}
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
                        <span className="flex items-center gap-1.5">
                            <Terminal size={13} className="text-blue-500" /> Active Intrusions
                        </span>
                        <StatusDotHover
                            tone="green"
                            pulse={activeSessions > 0}
                            title="Active Intrusions"
                            statusLabel={activeSessions > 0 ? "Active" : "Ready"}
                            description={
                                activeSessions > 0
                                    ? `${activeSessions} SSH session(s) are currently open on the sensor.`
                                    : "No active SSH sessions right now; monitoring is ready."
                            }
                        />
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-mono font-bold text-slate-900 dark:text-white tracking-tight">
                            {activeSessions}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                            / {totalConnections} total
                        </span>
                    </div>
                </div>

                {/* 3. Firewall Drops */}
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
                        <span className="flex items-center gap-1.5">
                            <Shield size={13} className="text-rose-500" /> Active Block Rules
                        </span>
                        <StatusDotHover
                            tone={blockedIpsCurrent > 0 ? "red" : "green"}
                            title="Active Block Rules"
                            statusLabel={blockedIpsCurrent > 0 ? "Enforced" : "Clear"}
                            description={
                                blockedIpsCurrent > 0
                                    ? `${blockedIpsCurrent} IP(s) currently have active deny rules with TTL expiry.`
                                    : "No IPs are actively blocked at the moment."
                            }
                        />
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-mono font-bold text-slate-900 dark:text-white tracking-tight">
                            {blockedIpsCurrent}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                            / {totalBlocks} historical
                        </span>
                    </div>
                </div>

                {/* 4. Intercepted Commands */}
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
                        <span className="flex items-center gap-1.5">
                            <Cpu size={13} className="text-purple-500" /> Commands Captured
                        </span>
                        <StatusDotHover
                            tone="green"
                            title="Commands Captured"
                            statusLabel="Active"
                            description="Counts shell commands intercepted inside the virtual filesystem sandbox."
                        />
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-mono font-bold text-slate-900 dark:text-white tracking-tight">
                            {totalCommands}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                            {totalAuthFailures} fail &middot; {totalAuthSuccesses} ok
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
}
