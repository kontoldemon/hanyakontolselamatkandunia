"use client";

import { Database, HardDrive, Radio, Server, ShieldCheck } from "lucide-react";
import type { SensorOperations } from "@/lib/liveEvents";
import { cn } from "@/lib/utils";
import StatusDotHover from "@/components/ui/StatusDotHover";

interface SensorPipelinePanelProps {
    operations: SensorOperations | null;
}

export default function SensorPipelinePanel({ operations }: SensorPipelinePanelProps) {
    const isLive = operations?.status === "live";
    const readiness = (operations?.sensor?.readiness?.data ?? {}) as Record<string, unknown>;
    const redisConnected = readiness.redis_connected === true;
    const clickhouseEnabled = readiness.clickhouse_enabled === true;
    const clickhouseOk = readiness.clickhouse_ok === true;
    const streamEnabled = readiness.stream_enabled === true;
    const pendingEvents = typeof readiness.pending_events === "number" ? readiness.pending_events : 0;
    const sshPort = typeof readiness.ssh_port === "number" ? readiness.ssh_port : null;
    const streamPort = typeof readiness.stream_port === "number" && readiness.stream_port > 0 ? readiness.stream_port : null;
    const deceptionLevel = typeof readiness.deception_level === "string" ? readiness.deception_level : "";
    const deceptionMode = readiness.deception_mode === "deterministic" ? "Deterministic" : readiness.deception_mode === "dynamic" ? "Dynamic" : "";
    const authoritative = operations?.authoritative === true;
    const telemetrySource = operations?.telemetrySource ?? "runtime";
    const deceptionLabel = deceptionLevel === "full"
        ? "Full VFS"
        : deceptionLevel === "restricted"
            ? "Restricted VFS"
            : deceptionLevel === "listener"
                ? "Port listener"
                : "Unknown";

    return (
        <div className="bg-white dark:bg-[#0a0a0a] rounded-xl border border-slate-200 dark:border-white/5 shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 sm:px-5 border-b border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.015] flex items-center justify-between gap-2">
                <h3 className="font-display font-semibold text-xs tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                    <Server size={14} className="text-blue-500" /> Sensor Engine &amp; Storage Bus
                </h3>
                <StatusDotHover
                    tone={authoritative ? "green" : isLive ? "yellow" : "red"}
                    pulse={authoritative}
                    title="Storage Authority"
                    statusLabel={authoritative ? "Live" : isLive ? "Fallback" : "Offline"}
                    description={
                        authoritative
                            ? "ClickHouse is reachable and serving authoritative historical and live telemetry."
                            : isLive
                                ? `Sensor is online, currently reading from ${telemetrySource} fallback.`
                                : "Sensor admin API did not respond on the latest poll."
                    }
                />
            </div>

            <div className="p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {/* 1. Sensor Daemon Node */}
                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <Radio size={13} className="text-blue-500" /> AsyncSSH Sensor
                        </span>
                        <StatusDotHover
                            tone={isLive ? "green" : "red"}
                            title="AsyncSSH Sensor"
                            statusLabel={isLive ? "Online" : "Offline"}
                            description={
                                isLive
                                    ? `Honeypot SSH daemon is reachable${sshPort ? ` on port ${sshPort}/TCP` : ""}.`
                                    : "Latest operations poll could not confirm sensor readiness."
                            }
                        />
                    </div>
                    <div className="space-y-0.5 leading-tight text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <div className="flex items-baseline gap-2">
                            <span className="shrink-0">Port:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-semibold truncate">{sshPort ? `${sshPort} / TCP` : "Unavailable"}</span>
                        </div>
                        <div className="flex items-baseline gap-2">
                            <span className="shrink-0">VFS:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-semibold truncate">{deceptionLabel}{deceptionMode ? ` / ${deceptionMode}` : ""}</span>
                        </div>
                    </div>
                </div>

                {/* 2. Pipeline Message Bus */}
                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <HardDrive size={13} className="text-amber-500" /> Event Pipeline
                        </span>
                        <StatusDotHover
                            tone={redisConnected ? "green" : "yellow"}
                            title="Event Pipeline"
                            statusLabel={redisConnected ? "Healthy" : "Standby"}
                            description={
                                redisConnected
                                    ? `Redis Streams is connected with ${pendingEvents} pending events queued.`
                                    : "Using in-memory ring fallback while Redis Streams status is unavailable."
                            }
                        />
                    </div>
                    <div className="space-y-0.5 leading-tight text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <div className="flex items-baseline gap-2">
                            <span className="shrink-0">Engine:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-semibold truncate">{redisConnected ? "Redis Streams" : "Memory Ring"}</span>
                        </div>
                        <div className="flex items-baseline gap-2">
                            <span className="shrink-0">Queue:</span>
                            <span className={cn("font-semibold truncate", pendingEvents > 0 ? "text-amber-500" : "text-slate-700 dark:text-slate-300")}>
                                {pendingEvents} events
                            </span>
                        </div>
                    </div>
                </div>

                {/* 3. ClickHouse Columnar Store */}
                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <Database size={13} className="text-purple-500" /> ClickHouse Store
                        </span>
                        <StatusDotHover
                            tone={clickhouseOk ? "green" : clickhouseEnabled ? "yellow" : "red"}
                            title="ClickHouse Store"
                            statusLabel={clickhouseOk ? "Healthy" : clickhouseEnabled ? "Degraded" : "Offline"}
                            description={
                                clickhouseOk
                                    ? "Columnar ClickHouse database responded healthy and is storing telemetry."
                                    : clickhouseEnabled
                                        ? "ClickHouse is enabled but the latest health check did not succeed."
                                        : "ClickHouse connection is unavailable in the current poll."
                            }
                        />
                    </div>
                    <div className="space-y-0.5 leading-tight text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <div className="flex items-baseline gap-2">
                            <span className="shrink-0">Store:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-semibold truncate">{clickhouseOk ? "Columnar Fast" : "Local State"}</span>
                        </div>
                        <div className="flex items-baseline gap-2">
                            <span className="shrink-0">Dedup:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-semibold truncate">ClickHouse Token</span>
                        </div>
                    </div>
                </div>

                {/* 4. Live Stream Socket */}
                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col justify-between space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <ShieldCheck size={13} className="text-emerald-500" /> Stream Gateway
                        </span>
                        <StatusDotHover
                            tone={streamEnabled ? "green" : "yellow"}
                            title="Stream Gateway"
                            statusLabel={streamEnabled ? "Active" : "Standby"}
                            description={
                                streamEnabled
                                    ? `Socket.IO live push stream is active${streamPort ? ` on port ${streamPort}/TCP` : ""}.`
                                    : "Push stream is on standby; dashboard continues updating via HTTP polling."
                            }
                        />
                    </div>
                    <div className="space-y-0.5 leading-tight text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <div className="flex items-baseline gap-2">
                            <span className="shrink-0">Port:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-semibold truncate">{streamPort ? `${streamPort} / TCP` : "Disabled"}</span>
                        </div>
                        <div className="flex items-baseline gap-2">
                            <span className="shrink-0">Mode:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-semibold truncate">Socket.IO Push</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
