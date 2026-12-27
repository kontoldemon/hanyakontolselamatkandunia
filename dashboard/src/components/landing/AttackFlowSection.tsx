"use client";

import { useEffect, useRef, useState } from "react";
import {
  BellRing,
  Cpu,
  Database,
  Monitor,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { SectionHeader } from "./LandingPrimitives";

interface FlowPhase {
  id: string;
  step: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  description: string;
  protocol: string;
  components: string[];
  accentText: string;
  accentBg: string;
  accentBorder: string;
  accentDot: string;
  icon: typeof Terminal;
}

const FLOW_PHASES: FlowPhase[] = [
  {
    id: "phase-ingress",
    step: "01",
    shortLabel: "Attacker",
    title: "Attacker Trapped in Honeypot",
    subtitle: "AsyncSSH · HTTP · DNS Deception",
    description:
      "Unauthorized SSH, HTTP, and DNS probes are routed into isolated honeypot listeners (22/2222, 8081, 53/5353). Intruders interact with a realistic virtual filesystem and canary decoys while the real host stays untouched.",
    protocol: "TCP 22 -> 2222 · VirtualFileSystem + LLM Shell",
    components: ["AsyncSSH", "Virtual FS", "Canary Decoys"],
    accentText: "text-blue-600 dark:text-blue-400",
    accentBg: "bg-blue-500/10",
    accentBorder: "border-blue-500/40",
    accentDot: "bg-blue-500",
    icon: Terminal,
  },
  {
    id: "phase-intel",
    step: "02",
    shortLabel: "Analyze",
    title: "Fingerprinting & Threat Scoring",
    subtitle: "HASSH · GeoIP · MITRE · IsolationForest",
    description:
      "Each SSH KEXINIT handshake generates a HASSH botnet fingerprint. Commands are enriched with GeoIP, mapped to MITRE ATT&CK techniques, and scored with an IsolationForest anomaly model up to a 0-100 risk score.",
    protocol: "HASSH DNA · MITRE T1059 / T1082 · Risk Score",
    components: ["HASSH DNA", "MITRE ATT&CK", "IsolationForest"],
    accentText: "text-indigo-600 dark:text-indigo-400",
    accentBg: "bg-indigo-500/10",
    accentBorder: "border-indigo-500/40",
    accentDot: "bg-indigo-500",
    icon: Cpu,
  },
  {
    id: "phase-containment",
    step: "03",
    shortLabel: "Auto-Block",
    title: "Automated Firewall Containment",
    subtitle: "Event Grid -> Azure Function -> NSG",
    description:
      "When risk crosses the containment threshold or a known botnet signature matches, the sensor publishes a CloudEvent to Azure Event Grid. An Azure Function inserts a priority 100-199 NSG deny rule with auto-expiry TTL (with local iptables fallback).",
    protocol: "CloudSentinel.BlockRequested -> NSG Priority 100",
    components: ["Event Grid", "Azure Function", "Azure NSG TTL"],
    accentText: "text-rose-600 dark:text-rose-400",
    accentBg: "bg-rose-500/10",
    accentBorder: "border-rose-500/40",
    accentDot: "bg-rose-500",
    icon: ShieldAlert,
  },
  {
    id: "phase-pipeline",
    step: "04",
    shortLabel: "Pipeline",
    title: "Durable Event Pipeline & Storage",
    subtitle: "Redis Streams + WAL -> ClickHouse",
    description:
      "Every login attempt, keystroke, and containment action is queued in Redis Streams (falling back to a local WAL if Redis is unreachable) and batch-forwarded into the private ClickHouse columnar VM for fast analytics and replay.",
    protocol: "Redis Streams + Local WAL -> ClickHouse VM",
    components: ["Redis Streams", "Local WAL", "ClickHouse"],
    accentText: "text-violet-600 dark:text-violet-400",
    accentBg: "bg-violet-500/10",
    accentBorder: "border-violet-500/40",
    accentDot: "bg-violet-500",
    icon: Database,
  },
  {
    id: "phase-web",
    step: "05",
    shortLabel: "Web UI",
    title: "Real-Time Web War Room",
    subtitle: "Socket.IO WSS -> Next.js on Vercel",
    description:
      "Redacted live telemetry streams over authenticated Socket.IO through Caddy TLS to the Next.js War Room dashboard. Analysts inspect the live threat map, replay sessions with Keystroke DVR, and query the AI Copilot.",
    protocol: "Socket.IO WSS (Token Auth) -> Next.js War Room",
    components: ["Socket.IO", "Keystroke DVR", "AI Copilot"],
    accentText: "text-sky-600 dark:text-sky-400",
    accentBg: "bg-sky-500/10",
    accentBorder: "border-sky-500/40",
    accentDot: "bg-sky-500",
    icon: Monitor,
  },
  {
    id: "phase-mobile",
    step: "06",
    shortLabel: "Mobile Push",
    title: "Instant Android Alert & Triage",
    subtitle: "FCM HTTP v1 -> Paired Android Companion",
    description:
      "High-risk events matching your alert policy dispatch real-time push notifications via Firebase Cloud Messaging (FCM HTTP v1) to paired Android phones using scoped device tokens for one-tap IP quarantine and ingress control.",
    protocol: "FCM HTTP v1 -> Android Companion (cs_mob_*)",
    components: ["FCM HTTP v1", "Android App", "One-Tap Block"],
    accentText: "text-emerald-600 dark:text-emerald-400",
    accentBg: "bg-emerald-500/10",
    accentBorder: "border-emerald-500/40",
    accentDot: "bg-emerald-500",
    icon: BellRing,
  },
];

export default function AttackFlowSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let rafId = 0;

    const updateActiveFromScroll = () => {
      rafId = 0;
      const targetY = window.innerHeight * 0.42;
      let closestIndex = 0;
      let closestDistance = Number.POSITIVE_INFINITY;

      cardRefs.current.forEach((el, idx) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cardCenter = rect.top + rect.height / 2;
        const distance = Math.abs(cardCenter - targetY);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestIndex = idx;
        }
      });

      setActiveIndex((prev) => (prev === closestIndex ? prev : closestIndex));
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateActiveFromScroll);
    };

    updateActiveFromScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const jumpToPhase = (index: number) => {
    setActiveIndex(index);
    const target = cardRefs.current[index];
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const activePhase = FLOW_PHASES[activeIndex];
  const progressRatio = activeIndex / (FLOW_PHASES.length - 1);

  return (
    <section
      id="architecture"
      className="relative scroll-mt-14 border-t border-border-line/[0.08] px-4 py-16 sm:py-24 md:px-6"
    >
      <div className="mx-auto max-w-5xl">
        <SectionHeader
          eyebrow="End-to-End Pipeline"
          title="From Attacker to Alert"
          sub="Scroll through every stage of the live architecture, from initial SSH probe to Azure NSG blocking and web or mobile notification."
        />

        {/* Mobile Sticky Phase Progress Bar */}
        <div className="sticky top-14 z-20 -mx-4 mt-6 border-y border-border-line/[0.08] bg-surface-bg/95 px-4 py-2.5 lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold ${activePhase.accentBg} ${activePhase.accentText}`}
              >
                {activePhase.step}
              </span>
              <span className="truncate font-display text-xs font-semibold text-text-primary">
                {activePhase.title}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-text-muted">
              {activeIndex + 1}/{FLOW_PHASES.length}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            {FLOW_PHASES.map((phase, idx) => (
              <button
                key={phase.id}
                type="button"
                onClick={() => jumpToPhase(idx)}
                aria-label={`Jump to phase ${phase.step}: ${phase.title}`}
                className="h-1.5 flex-1 rounded-full bg-border-line/10 overflow-hidden"
              >
                <span
                  className={`block h-full rounded-full transition-colors duration-200 ${
                    idx <= activeIndex ? activePhase.accentDot : "bg-transparent"
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Split Layout: Sticky Diagram (Left) + Scrollable Phase Cards (Right) */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:mt-12 lg:grid-cols-12 lg:gap-8">
          {/* Desktop Sticky Interactive Flow Diagram */}
          <div className="hidden lg:col-span-5 lg:block">
            <div className="sticky top-24 rounded-2xl border border-border-line/[0.12] bg-surface-card p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-border-line/[0.08] pb-3">
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-text-muted">
                  Live Signal Flow
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${activePhase.accentBg} ${activePhase.accentText} ${activePhase.accentBorder}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${activePhase.accentDot}`} />
                  Phase {activePhase.step} / 06
                </span>
              </div>

              {/* Connected Vertical Node Graph */}
              <div className="relative mt-4 pl-2">
                {/* Base Track + Active Progress Line (crisp 2px height transition, no scaleY layer flicker) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-5 bottom-5 left-[32px] z-0 w-[2px] overflow-hidden rounded-full bg-border-line/10"
                >
                  <div
                    className="w-full rounded-full bg-blue-500 transition-[height] duration-300 ease-out"
                    style={{ height: `${progressRatio * 100}%` }}
                  />
                </div>

                <div className="space-y-2.5">
                  {FLOW_PHASES.map((phase, idx) => {
                    const Icon = phase.icon;
                    const isActive = idx === activeIndex;
                    const isPassed = idx < activeIndex;
                    return (
                      <button
                        key={phase.id}
                        type="button"
                        onClick={() => jumpToPhase(idx)}
                        className={`relative z-10 flex w-full items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition-colors duration-200 ${
                          isActive
                            ? `${phase.accentBorder} ${phase.accentBg}`
                            : "border-transparent hover:border-border-line/10 hover:bg-surface-panel/50"
                        }`}
                      >
                        <div
                          className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border bg-surface-card transition-colors duration-200 ${
                            isActive
                              ? `${phase.accentBorder} ${phase.accentText}`
                              : isPassed
                                ? "border-blue-500/40 text-blue-600 dark:text-blue-400"
                                : "border-border-line/15 text-text-muted"
                          }`}
                        >
                          <Icon size={14} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate font-display text-xs font-semibold ${
                                isActive
                                  ? "text-text-primary"
                                  : isPassed
                                    ? "text-text-primary/80"
                                    : "text-text-muted"
                              }`}
                            >
                              {phase.shortLabel}
                            </span>
                            <span className="font-mono text-[10px] text-text-muted">
                              {phase.step}
                            </span>
                          </div>
                          <p className="truncate font-mono text-[10px] text-text-muted">
                            {phase.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Stage Telemetry Footer */}
              <div className="mt-4 rounded-xl border border-border-line/[0.08] bg-surface-panel/60 px-3 py-2.5">
                <div className="font-mono text-[9.5px] uppercase tracking-wider text-text-muted">
                  Active Handoff
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] font-medium text-text-primary">
                  {activePhase.protocol}
                </div>
              </div>
            </div>
          </div>

          {/* Scrollable Phase Cards (Right on Desktop, Full Width on Mobile) */}
          <div className="lg:col-span-7 lg:py-4">
            {FLOW_PHASES.map((phase, idx) => {
              const Icon = phase.icon;
              const isActive = idx === activeIndex;
              const isPassed = idx < activeIndex;
              const isLast = idx === FLOW_PHASES.length - 1;
              return (
                <div key={phase.id}>
                  <div
                    ref={(el) => {
                      cardRefs.current[idx] = el;
                    }}
                    data-phase-index={idx}
                    onClick={() => setActiveIndex(idx)}
                    className={`cursor-pointer rounded-2xl border p-5 transition-colors duration-200 sm:p-6 ${
                      isActive
                        ? `${phase.accentBorder} bg-surface-card shadow-sm`
                        : "border-border-line/[0.1] bg-surface-card/70 opacity-85 hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${phase.accentBg} ${phase.accentBorder} ${phase.accentText}`}
                        >
                          <Icon size={15} />
                        </div>
                        <div className="min-w-0">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-text-muted">
                            Phase {phase.step} &middot; {phase.shortLabel}
                          </span>
                          <h3 className="truncate font-display text-sm font-bold text-text-primary sm:text-base">
                            {phase.title}
                          </h3>
                        </div>
                      </div>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          isActive ? phase.accentDot : "bg-border-line/20"
                        }`}
                      />
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-text-muted sm:text-[13px]">
                      {phase.description}
                    </p>

                    <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                      {phase.components.map((comp) => (
                        <span
                          key={comp}
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                            isActive
                              ? `${phase.accentBg} ${phase.accentText} ${phase.accentBorder}`
                              : "border-border-line/10 bg-surface-panel/60 text-text-muted"
                          }`}
                        >
                          {comp}
                        </span>
                      ))}
                    </div>

                    <div className="mt-3 border-t border-border-line/[0.08] pt-2.5 font-mono text-[10.5px] text-text-muted">
                      {phase.protocol}
                    </div>
                  </div>

                  {/* Card-to-Card Flush Vertical Flow Connector */}
                  {!isLast && (
                    <div
                      aria-hidden="true"
                      className="flex justify-center"
                    >
                      <div
                        className={`h-7 w-[2px] transition-colors duration-200 lg:h-11 ${
                          isPassed || isActive
                            ? "bg-blue-500/80"
                            : "bg-border-line/15"
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
