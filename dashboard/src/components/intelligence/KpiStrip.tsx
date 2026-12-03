"use client";

import { Activity, ShieldAlert, Users, Network, Zap, ShieldCheck, Timer, type LucideIcon } from "lucide-react";

interface KpiStripProps {
  totalEvents: number;
  uniqueIps: number;
  totalCountries: number;
  uniqueCommands: number;
  avgRisk: number;
  blockRate: number;
  avgMttbMs: number;
}

export default function KpiStrip({ totalEvents, uniqueIps, totalCountries, uniqueCommands, avgRisk, blockRate, avgMttbMs }: KpiStripProps) {
  const safeAvgRisk = Math.min(100, Math.max(0, Number.isFinite(avgRisk) ? avgRisk : 0));
  const safeBlockRate = Math.min(100, Math.max(0, Number.isFinite(blockRate) ? blockRate : 0));
  const blockRateLabel = `${Number(safeBlockRate.toFixed(1))}%`;
  const mttbLabel = Number.isFinite(avgMttbMs) && avgMttbMs > 0 ? `${avgMttbMs.toFixed(2)}ms` : "--";

  const kpis: Array<{ label: string; value: string; icon: LucideIcon; color: string; bg: string; title?: string }> = [
    { label: "Total Events", value: totalEvents.toLocaleString(), icon: Activity, color: "text-blue-500", bg: "bg-blue-500/10" },
    { label: "Unique IPs", value: uniqueIps.toLocaleString(), icon: Users, color: "text-purple-500", bg: "bg-purple-500/10" },
    { label: "Countries", value: totalCountries.toLocaleString(), icon: Network, color: "text-indigo-500", bg: "bg-indigo-500/10" },
    { label: "Unique Cmds", value: uniqueCommands.toLocaleString(), icon: ShieldAlert, color: "text-amber-500", bg: "bg-amber-500/10" },
    { label: "Avg Risk", value: safeAvgRisk.toFixed(1), icon: Zap, color: "text-orange-500", bg: "bg-orange-500/10" },
    { label: "Block Rate", value: blockRateLabel, icon: ShieldCheck, color: "text-emerald-500", bg: "bg-emerald-500/10" },
    { label: "Avg MTTB", value: mttbLabel, icon: Timer, color: "text-cyan-500", bg: "bg-cyan-500/10", title: avgMttbMs > 0 ? "Connection-weighted average of measured block times" : "No measured blocks yet" },
  ];

  return (
    <div className="flex md:grid md:grid-cols-4 xl:grid-cols-7 gap-2.5 sm:gap-3 shrink-0 overflow-x-auto snap-x snap-mandatory pb-1 md:pb-0 terminal-scrollbar">
      {kpis.map((kpi, i) => (
        <div key={i} title={kpi.title} className="bg-white dark:bg-[#0a0a0a] rounded-xl border border-slate-200 dark:border-white/5 p-2.5 sm:p-3 flex items-center gap-2.5 sm:gap-3 shadow-sm min-w-[144px] shrink-0 snap-start md:min-w-0">
          <div className={`p-2 rounded-lg shrink-0 ${kpi.bg}`}>
            <kpi.icon size={16} className={kpi.color} />
          </div>
          <div className="min-w-0">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium leading-none mb-1 truncate">{kpi.label}</div>
            <div className="font-mono text-base font-bold text-slate-900 dark:text-white leading-tight truncate">{kpi.value}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
