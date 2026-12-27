"use client";

import { useEffect, useState } from "react";
import { Power, Volume2, VolumeX, Zap } from "lucide-react";
import CustomDropdown from "@/components/ui/CustomDropdown";
import { cn } from "@/lib/utils";
import {
    playCloseChime,
    playConnectChime,
    readSoundNotifyEnabled,
    setSoundNotifyEnabled,
    SOUND_CHANGED_EVENT,
} from "@/components/layout/ConnectionSoundNotifier";

interface ContainmentExposureSectionProps {
    containmentTrigger: string;
    setContainmentTrigger: (v: string) => void;
    containmentExecution: string;
    setContainmentExecution: (v: string) => void;
    exposurePaused: boolean;
    exposureBusy: boolean;
    exposureSyncing: boolean;
    exposureCooldownActive: boolean;
    cooldownRemainingSec: number;
    sensorOnline: boolean;
    effectiveExposureEnabled?: boolean | null;
    openExposureConfirm: () => void;
}

export default function ContainmentExposureSection({
    containmentTrigger,
    setContainmentTrigger,
    containmentExecution,
    setContainmentExecution,
    exposurePaused,
    exposureBusy,
    exposureSyncing,
    exposureCooldownActive,
    cooldownRemainingSec,
    sensorOnline,
    effectiveExposureEnabled,
    openExposureConfirm,
}: ContainmentExposureSectionProps) {
    const [soundEnabled, setSoundEnabled] = useState(true);

    useEffect(() => {
        const rafId = window.requestAnimationFrame(() => {
            setSoundEnabled(readSoundNotifyEnabled());
        });
        const onChanged = (event: Event) => {
            const custom = event as CustomEvent<boolean>;
            if (typeof custom.detail === "boolean") {
                setSoundEnabled(custom.detail);
            } else {
                setSoundEnabled(readSoundNotifyEnabled());
            }
        };
        window.addEventListener(SOUND_CHANGED_EVENT, onChanged);
        return () => {
            window.cancelAnimationFrame(rafId);
            window.removeEventListener(SOUND_CHANGED_EVENT, onChanged);
        };
    }, []);

    const handleToggleSound = () => {
        const next = !soundEnabled;
        setSoundEnabled(next);
        setSoundNotifyEnabled(next);
    };

    return (
        <section id="sec-containment" className="space-y-3.5 scroll-mt-2 animate-in fade-in duration-150">
            <div className="space-y-3.5">
                {/* Exposure Gateway */}
                <div className="bg-white dark:bg-[#0a0a0a] rounded-xl border border-slate-200 dark:border-white/5 shadow-xs overflow-hidden">
                    <div className="px-4 py-2.5 sm:px-5 border-b border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.015]">
                        <h3 className="font-display font-semibold text-xs tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                            <Power size={14} className="text-blue-500" /> Ingress Exposure Control
                        </h3>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-white/5">
                        <div className="px-4 py-3 sm:py-2.5 sm:px-5 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                            <div className="min-w-0 sm:pr-2">
                                <div className="flex items-center gap-1.5">
                                    <label className="text-xs font-semibold text-slate-900 dark:text-white">Public Ingress Forwarding</label>
                                    <span
                                        className={cn(
                                            "w-2 h-2 rounded-full",
                                            effectiveExposureEnabled === false
                                                ? "bg-amber-500"
                                                : effectiveExposureEnabled === true
                                                    ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                                                    : "bg-slate-400"
                                        )}
                                        title={effectiveExposureEnabled === false ? "Gateway Offline" : effectiveExposureEnabled === true ? "Gateway Active" : "Gateway state unknown"}
                                    />
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 sm:truncate">
                                    {sensorOnline
                                        ? "Sensor API active. Toggling offline detaches public IP forwarding rules immediately."
                                        : "Sensor API unreachable. Ingress status cannot be modified."}
                                </p>
                            </div>
                            <button
                                type="button"
                                disabled={exposureBusy || exposureSyncing || exposureCooldownActive || !sensorOnline}
                                onClick={openExposureConfirm}
                                className={cn(
                                    "h-9 sm:h-7 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium transition-all shadow-xs disabled:opacity-50 cursor-pointer shrink-0",
                                    exposurePaused
                                        ? "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                        : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                                )}
                            >
                                <Power size={11} />
                                <span>
                                    {exposureBusy || exposureSyncing
                                        ? "Applying..."
                                        : exposureCooldownActive
                                            ? `Cooldown ${cooldownRemainingSec}s`
                                            : exposurePaused
                                                ? "Set Online"
                                                : "Set Offline"}
                                </span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* CONTAINMENT Containment Pipeline */}
                <div className="bg-white dark:bg-[#0a0a0a] rounded-xl border border-slate-200 dark:border-white/5 shadow-xs overflow-hidden">
                    <div className="px-4 py-2.5 sm:px-5 border-b border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.015]">
                        <h3 className="font-display font-semibold text-xs tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                            <Zap size={14} className="text-blue-500" /> Automated Containment Pipeline
                        </h3>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-white/5">
                        <div className="px-4 py-3 sm:py-2.5 sm:px-5 flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                            <div className="min-w-0 sm:pr-2">
                                <label className="text-xs font-semibold text-slate-900 dark:text-white block sm:truncate">Containment Trigger</label>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 sm:truncate">Pattern required for network isolation.</p>
                            </div>
                            <div className="w-full sm:w-56 shrink-0">
                                <CustomDropdown
                                    options={[
                                        { label: "Risk Score Threshold", value: "risk" },
                                        { label: "MITRE Match (>1)", value: "mitre" },
                                        { label: "Auth Spike (>10/m)", value: "auth_spike" },
                                        { label: "Any Input", value: "any_input" },
                                    ]}
                                    value={containmentTrigger}
                                    onChange={setContainmentTrigger}
                                />
                            </div>
                        </div>

                        <div className="px-4 py-3 sm:py-2.5 sm:px-5 flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                            <div className="min-w-0 sm:pr-2">
                                <label className="text-xs font-semibold text-slate-900 dark:text-white block sm:truncate">Execution Runtime</label>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 sm:truncate">Async task execution engine.</p>
                            </div>
                            <div className="w-full sm:w-56 shrink-0">
                                <CustomDropdown
                                    options={[
                                        { label: "Azure Function (Event Grid)", value: "eventgrid" },
                                        { label: "Host Netfilter Daemon", value: "host" },
                                    ]}
                                    value={containmentExecution}
                                    onChange={setContainmentExecution}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Live Audio Notifications */}
                <div className="bg-white dark:bg-[#0a0a0a] rounded-xl border border-slate-200 dark:border-white/5 shadow-xs overflow-hidden">
                    <div className="px-4 py-2.5 sm:px-5 border-b border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.015]">
                        <h3 className="font-display font-semibold text-xs tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                            {soundEnabled ? (
                                <Volume2 size={14} className="text-blue-500" />
                            ) : (
                                <VolumeX size={14} className="text-slate-400" />
                            )}{" "}
                            Connection Sound Alerts
                        </h3>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-white/5">
                        <div className="px-4 py-3 sm:py-2.5 sm:px-5 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                            <div className="min-w-0 sm:pr-2">
                                <label className="text-xs font-semibold text-slate-900 dark:text-white block sm:truncate">
                                    Live Connect &amp; Close Chimes
                                </label>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 sm:truncate">
                                    Play subtle audio alerts when attackers connect or disconnect (1.5s cooldown).
                                </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => playConnectChime()}
                                    className="h-9 sm:h-7 rounded-lg px-2.5 text-[11px] font-medium border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                                    title="Preview connect chime"
                                >
                                    Test In
                                </button>
                                <button
                                    type="button"
                                    onClick={() => playCloseChime()}
                                    className="h-9 sm:h-7 rounded-lg px-2.5 text-[11px] font-medium border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                                    title="Preview disconnect chime"
                                >
                                    Test Out
                                </button>
                                <button
                                    type="button"
                                    onClick={handleToggleSound}
                                    className={cn(
                                        "h-9 sm:h-7 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium transition-all shadow-xs cursor-pointer border",
                                        soundEnabled
                                            ? "bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-500/25"
                                            : "bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/10",
                                    )}
                                >
                                    {soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
                                    <span>{soundEnabled ? "ON" : "Muted"}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
