"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

export function formatDuration(ms: number): string {
    if (!Number.isFinite(ms) || ms <= 0) return "0.0s";
    if (ms < 1000) return `${(ms / 1000).toFixed(1)}s`;
    const secs = ms / 1000;
    if (secs < 60) return `${secs.toFixed(1)}s`;
    const mins = Math.floor(secs / 60);
    const rem = Math.round(secs % 60);
    return `${mins}m ${rem}s`;
}

export function formatTokens(count: number): string {
    if (!Number.isFinite(count) || count <= 0) return "0";
    if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
    return String(Math.round(count));
}

function useElapsedTimer(active: boolean, startedAt: number): number {
    const [elapsed, setElapsed] = useState(0);

    useEffect(() => {
        if (!active || !startedAt) {
            return;
        }
        const tick = () => setElapsed(Math.max(0, Date.now() - startedAt));
        tick();
        const id = window.setInterval(tick, 100);
        return () => window.clearInterval(id);
    }, [active, startedAt]);

    return active ? elapsed : 0;
}

interface ThinkingBlockProps {
    thinkingText?: string;
    active: boolean;
    startedAt?: number;
    thinkingMs?: number;
}

export default function ThinkingBlock({
    thinkingText = "",
    active,
    startedAt = 0,
    thinkingMs,
}: ThinkingBlockProps) {
    const [expanded, setExpanded] = useState(false);
    const liveMs = useElapsedTimer(active, startedAt);
    const contentRef = useRef<HTMLDivElement>(null);
    const hasThinking = thinkingText.trim().length > 0;

    useEffect(() => {
        if (expanded && active && contentRef.current) {
            contentRef.current.scrollTop = contentRef.current.scrollHeight;
        }
    }, [thinkingText, expanded, active]);

    if (!active && !hasThinking && !(thinkingMs && thinkingMs > 0)) {
        return null;
    }

    const durationMs = active ? liveMs : (thinkingMs ?? 0);
    const label = active ? "Thinking" : "Thought for";
    const lastLine = thinkingText.trim().split("\n").filter(Boolean).pop() ?? "";

    return (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
            <button
                type="button"
                onClick={() => hasThinking && setExpanded((prev) => !prev)}
                aria-expanded={hasThinking ? expanded : undefined}
                disabled={!hasThinking}
                className="group -ml-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors enabled:hover:text-slate-800 dark:enabled:hover:text-slate-200 disabled:cursor-default"
            >
                <span className={active ? "cs-shimmer font-medium" : "font-medium"}>
                    {label}
                </span>
                <span className="tabular-nums opacity-85">{formatDuration(durationMs)}</span>
                {hasThinking && (
                    <ChevronRight
                        size={12}
                        aria-hidden
                        className={`transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            expanded ? "rotate-90" : ""
                        }`}
                    />
                )}
            </button>

            {active && !expanded && lastLine && (
                <p className="mt-0.5 truncate pl-0.5 text-[10.5px] opacity-75" aria-hidden>
                    {lastLine}
                </p>
            )}

            {hasThinking && (
                <div className="cs-collapsible" data-open={expanded}>
                    <div>
                        <div
                            ref={contentRef}
                            className="mt-1 max-h-40 overflow-y-auto border-l-2 border-slate-300/80 dark:border-white/20 py-0.5 pl-2.5 text-[10.5px] leading-relaxed whitespace-pre-wrap text-slate-500 dark:text-slate-400 font-mono terminal-scrollbar"
                        >
                            {thinkingText.trim()}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
