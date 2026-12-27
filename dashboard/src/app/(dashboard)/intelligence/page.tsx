"use client";

import { ChevronDown, ChevronUp, Download, FileText, Loader2 } from "lucide-react";
import { useState, useCallback, useEffect, useRef } from "react";
import { useAgentCommand } from "@/lib/AgentContext";
import { useDashboardStats, useSensorOperations } from "@/lib/liveEvents";
import {
    downloadDetailedIntelligenceJson,
    fetchDetailedIntelligenceReport,
    openPrintableIntelligenceReport,
} from "@/lib/intelligenceReport";
import CustomDropdown from "@/components/ui/CustomDropdown";
import ScrollDownHint from "@/components/ui/ScrollDownHint";
import CountryStatsPanel from "@/components/intelligence/CountryStatsPanel";
import TimingHeatmapPanel from "@/components/intelligence/TimingHeatmapPanel";
import NetworkStatsPanel from "@/components/intelligence/NetworkStatsPanel";
import RiskScorePanel from "@/components/intelligence/RiskScorePanel";
import ContainmentBreakdownPanel from "@/components/intelligence/ContainmentBreakdownPanel";
import KpiStrip from "@/components/intelligence/KpiStrip";
import TimeSeriesPanel from "@/components/intelligence/TimeSeriesPanel";
import SessionDepthPanel from "@/components/intelligence/SessionDepthPanel";
import AnomalyDetectionPanel from "@/components/intelligence/AnomalyDetectionPanel";
import AttackDistributionPanels from "@/components/intelligence/AttackDistributionPanels";
import {
    CommandsAndPasswordsPanels,
    FingerprintsPanel,
} from "@/components/intelligence/CommandsAndPasswordsPanels";
import {
    TIMELINE_OPTIONS,
    useIntelligenceViewData,
    type GlobalTimeline,
} from "@/components/intelligence/useIntelligenceViewData";

const INITIAL_PANELS: Record<string, boolean> = {
    attackTypes: false,
    mitre: false,
    countries: false,
    timing: false,
    network: false,
    commands: false,
    passwords: false,
    fingerprints: false,
    risk: false,
    containment: false,
    timeSeries: false,
    sessionDepth: false,
    anomaly: false,
};

export default function IntelligencePage() {
    const [commandMode, setCommandMode] = useState<"most" | "least">("most");
    const [commandSearch, setCommandSearch] = useState("");
    const [commandPage, setCommandPage] = useState(1);
    const [timeline, setTimeline] = useState<GlobalTimeline>("all");
    const [panels, setPanels] = useState<Record<string, boolean>>(INITIAL_PANELS);

    const toggleAllPanels = (expand: boolean) => {
        setPanels(Object.fromEntries(Object.keys(INITIAL_PANELS).map((k) => [k, expand])));
    };

    const togglePanel = (panelId: string) => {
        setPanels((prev) => ({
            ...prev,
            [panelId]: !prev[panelId],
        }));
    };

    useAgentCommand("intel.sort", useCallback((v: string) => { setCommandMode(v as "most" | "least"); setCommandPage(1); }, []));
    useAgentCommand("intel.search", useCallback((v: string) => { setCommandSearch(v); setCommandPage(1); }, []));
    useAgentCommand("intel.page", useCallback((v: string) => setCommandPage(Math.max(1, parseInt(v, 10) || 1)), []));

    const {
        stats,
        filteredLiveLogs,
        filteredSessions,
        attackTypes,
        totalAttacks,
        mitreData,
        fingerprints,
        pagedCommands,
        uniqueCommandCount,
        commandCurrentPage,
        commandTotalPages,
        pageSize,
        pageNumbers,
        passwordWords,
        maxPasswordCount,
        kpiValues,
    } = useIntelligenceViewData({ timeline, commandMode, commandSearch, commandPage });

    const operations = useSensorOperations();
    const isAllExpanded = Object.values(panels).every(Boolean);

    const scrollRef = useRef<HTMLDivElement>(null);
    const [showScrollDown, setShowScrollDown] = useState(false);

    const handleScroll = useCallback(() => {
        if (!scrollRef.current) return;
        const el = scrollRef.current;
        const dist = el.scrollHeight - (el.scrollTop + el.clientHeight);
        setShowScrollDown(dist > 35);
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (!scrollRef.current) return;
            const el = scrollRef.current;
            setShowScrollDown(el.scrollHeight - el.clientHeight > 35);
        }, 150);
        return () => clearTimeout(timer);
    }, [panels]);

    const [exportingMode, setExportingMode] = useState<"pdf" | "json" | null>(null);
    const [exportError, setExportError] = useState<string | null>(null);

    const buildLocalContext = useCallback(() => ({
        exportedAt: new Date().toISOString(),
        timeline,
        kpis: kpiValues,
        totalAttacks,
        attackTypes,
        mitreTechniques: mitreData,
        fingerprints,
        source: operations?.source,
        sensor: operations?.sensor,
    }), [timeline, kpiValues, totalAttacks, attackTypes, mitreData, fingerprints, operations]);

    const exportPrintableReport = useCallback(async () => {
        setExportingMode("pdf");
        setExportError(null);
        try {
            const report = await fetchDetailedIntelligenceReport();
            const label = TIMELINE_OPTIONS.find((opt) => opt.value === timeline)?.label ?? timeline;
            openPrintableIntelligenceReport(report, label);
        } catch (err) {
            setExportError(err instanceof Error ? err.message : "Failed to generate SOC report");
        } finally {
            setExportingMode(null);
        }
    }, [timeline]);

    const downloadIntelligenceReport = useCallback(async () => {
        setExportingMode("json");
        setExportError(null);
        try {
            const report = await fetchDetailedIntelligenceReport();
            downloadDetailedIntelligenceJson(report, buildLocalContext());
        } catch {
            // Fallback to local dashboard snapshot if sensor report endpoint is unreachable
            downloadDetailedIntelligenceJson(null, buildLocalContext());
        } finally {
            setExportingMode(null);
        }
    }, [buildLocalContext]);

    useEffect(() => {
        const handleExport = () => void exportPrintableReport();
        window.addEventListener("agent:export", handleExport);
        return () => window.removeEventListener("agent:export", handleExport);
    }, [exportPrintableReport]);

    const dashboardStats = useDashboardStats();
    const parsedSummaryMttb = Number.parseFloat(dashboardStats.mttb);
    const summaryMttbMs = Number.isFinite(parsedSummaryMttb) && parsedSummaryMttb > 0 ? parsedSummaryMttb : 0;

    return (
        <div className="h-full flex flex-col gap-3 overflow-hidden pt-1 relative">
            <div className="flex flex-wrap justify-between sm:justify-end items-center gap-2 shrink-0 px-1 pt-0.5">
                {exportError && (
                    <span className="text-[11px] text-red-500 dark:text-red-400 mr-auto">
                        {exportError}
                    </span>
                )}
                <button
                    onClick={() => void exportPrintableReport()}
                    disabled={exportingMode !== null}
                    className="h-10 sm:h-8 flex items-center gap-1.5 px-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-medium transition-colors shadow-sm"
                    title="Generate Detailed SOC & Backend Diagnostics Report (Print / Save as PDF)"
                >
                    {exportingMode === "pdf" ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
                    <span>SOC Report (PDF)</span>
                </button>
                <CustomDropdown
                    options={TIMELINE_OPTIONS}
                    value={timeline}
                    onChange={(value) => setTimeline(value as GlobalTimeline)}
                    className="w-28"
                />
                <button
                    onClick={() => void downloadIntelligenceReport()}
                    disabled={exportingMode !== null}
                    className="h-10 sm:h-8 flex items-center gap-1.5 px-3 bg-white dark:bg-[#0a0a0a] border border-slate-200 dark:border-white/10 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-60 transition-colors shadow-sm"
                    title="Export Full Detailed Intelligence + Backend Diagnostics JSON"
                >
                    {exportingMode === "json" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    <span>Detailed JSON</span>
                </button>
                <button
                    onClick={() => toggleAllPanels(!isAllExpanded)}
                    className="h-10 sm:h-8 flex items-center gap-1.5 px-3 bg-white dark:bg-[#0a0a0a] border border-slate-200 dark:border-white/10 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors shadow-sm"
                >
                    {isAllExpanded ? (
                        <><ChevronUp size={14} /> Collapse All</>
                    ) : (
                        <><ChevronDown size={14} /> Expand All</>
                    )}
                </button>
            </div>

            <KpiStrip
                totalEvents={kpiValues.totalEvents}
                uniqueIps={kpiValues.uniqueIps}
                totalCountries={kpiValues.totalCountries}
                uniqueCommands={kpiValues.uniqueCommands}
                avgRisk={kpiValues.avgRisk}
                blockRate={kpiValues.blockRate}
                avgMttbMs={timeline === "all" && summaryMttbMs > 0 ? summaryMttbMs : kpiValues.avgMttbMs}
            />

            <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto terminal-scrollbar min-h-0 pb-1 pr-2 space-y-2.5">
                <AttackDistributionPanels
                    attackTypesExpanded={panels.attackTypes}
                    mitreExpanded={panels.mitre}
                    onToggleAttackTypes={() => togglePanel("attackTypes")}
                    onToggleMitre={() => togglePanel("mitre")}
                    attackTypes={attackTypes}
                    totalAttacks={totalAttacks}
                    mitreData={mitreData}
                />

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-start">
                    <CountryStatsPanel expanded={panels.countries} onToggle={() => togglePanel("countries")} countries={stats.countries} />
                    <TimingHeatmapPanel expanded={panels.timing} onToggle={() => togglePanel("timing")} heatmap={stats.heatmap} />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-start">
                    <NetworkStatsPanel expanded={panels.network} onToggle={() => togglePanel("network")} isps={stats.isps} />
                    <FingerprintsPanel expanded={panels.fingerprints} onToggle={() => togglePanel("fingerprints")} fingerprints={fingerprints} />
                </div>

                <CommandsAndPasswordsPanels
                    commandsExpanded={panels.commands}
                    passwordsExpanded={panels.passwords}
                    onToggleCommands={() => togglePanel("commands")}
                    onTogglePasswords={() => togglePanel("passwords")}
                    commandMode={commandMode}
                    onCommandModeChange={(mode) => { setCommandMode(mode); setCommandPage(1); }}
                    commandSearch={commandSearch}
                    onCommandSearchChange={(search) => { setCommandSearch(search); setCommandPage(1); }}
                    pagedCommands={pagedCommands}
                    uniqueCommandCount={uniqueCommandCount}
                    commandCurrentPage={commandCurrentPage}
                    commandTotalPages={commandTotalPages}
                    pageSize={pageSize}
                    pageNumbers={pageNumbers}
                    onCommandPageChange={setCommandPage}
                    passwordWords={passwordWords}
                    maxPasswordCount={maxPasswordCount}
                />

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-start">
                    <RiskScorePanel expanded={panels.risk} onToggle={() => togglePanel("risk")} risk={stats.risk} />
                    <ContainmentBreakdownPanel expanded={panels.containment} onToggle={() => togglePanel("containment")} containment={stats.containment} />
                </div>

                <div className="grid grid-cols-1 gap-2.5 items-start">
                    <TimeSeriesPanel
                        expanded={panels.timeSeries}
                        onToggle={() => togglePanel("timeSeries")}
                        timelineWindow={timeline}
                    />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-start">
                    <SessionDepthPanel
                        expanded={panels.sessionDepth}
                        onToggle={() => togglePanel("sessionDepth")}
                        sessions={filteredSessions}
                    />
                    <AnomalyDetectionPanel
                        expanded={panels.anomaly}
                        onToggle={() => togglePanel("anomaly")}
                        logs={filteredLiveLogs}
                        anomaly={operations?.sensor?.anomaly}
                    />
                </div>
            </div>

            <ScrollDownHint visible={showScrollDown} />
        </div>
    );
}
