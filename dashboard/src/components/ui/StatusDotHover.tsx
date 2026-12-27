"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export type DotTone = "green" | "yellow" | "red";

const DOT_BG: Record<DotTone, string> = {
    green: "bg-emerald-500",
    yellow: "bg-amber-500",
    red: "bg-rose-500",
};

const BADGE_STYLE: Record<DotTone, string> = {
    green: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    yellow: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    red: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
};

interface StatusDotHoverProps {
    tone: DotTone;
    title: string;
    statusLabel: string;
    description: string;
    pulse?: boolean;
}

export default function StatusDotHover({
    tone,
    title,
    statusLabel,
    description,
    pulse = false,
}: StatusDotHoverProps) {
    const triggerRef = useRef<HTMLButtonElement>(null);
    const closeTimerRef = useRef<number | null>(null);
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

    useEffect(() => {
        return () => {
            if (closeTimerRef.current !== null) {
                window.clearTimeout(closeTimerRef.current);
            }
        };
    }, []);

    const updatePosition = useCallback(() => {
        const el = triggerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cardWidth = 230;
        const cardHeight = 96;
        let left = rect.left + rect.width / 2 - cardWidth / 2;
        left = Math.max(12, Math.min(window.innerWidth - cardWidth - 12, left));
        let top = rect.bottom + 8;
        if (top + cardHeight > window.innerHeight - 12) {
            top = Math.max(12, rect.top - cardHeight - 8);
        }
        setPos({ top, left });
    }, []);

    const show = () => {
        if (closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
        updatePosition();
        setOpen(true);
    };

    const scheduleHide = () => {
        if (closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current);
        }
        closeTimerRef.current = window.setTimeout(() => setOpen(false), 120);
    };

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                aria-label={`${title}: ${statusLabel}`}
                onMouseEnter={show}
                onMouseLeave={scheduleHide}
                onFocus={show}
                onBlur={scheduleHide}
                onClick={() => (open ? setOpen(false) : show())}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full focus:outline-none focus:ring-1 focus:ring-blue-400/50 cursor-pointer"
            >
                <span
                    className={cn(
                        "w-2 h-2 rounded-full",
                        DOT_BG[tone],
                        pulse && "animate-pulse",
                    )}
                />
            </button>

            {typeof document !== "undefined" && open && pos
                ? createPortal(
                    <div
                        role="tooltip"
                        onMouseEnter={show}
                        onMouseLeave={scheduleHide}
                        style={{
                            top: pos.top,
                            left: pos.left,
                            width: 230,
                            backdropFilter: "url(#cs-liquid-glass-status) blur(2px) saturate(145%)",
                            WebkitBackdropFilter: "blur(3px) saturate(145%)",
                        }}
                        className="fixed z-[500] overflow-hidden rounded-2xl border border-slate-900/[0.11] dark:border-white/[0.18] bg-white/[0.38] dark:bg-black/[0.36] px-3 py-2.5 text-slate-900 dark:text-slate-100 shadow-[0_14px_34px_rgba(15,23,42,0.14),0_2px_8px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.92),inset_0_-1px_0_rgba(15,23,42,0.06),inset_1px_0_0_rgba(255,255,255,0.65)] dark:shadow-[0_16px_38px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.18),inset_0_-1px_0_rgba(255,255,255,0.04)] animate-in fade-in zoom-in-95 duration-150"
                    >
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-2xl bg-[linear-gradient(135deg,rgba(255,255,255,0.62)_0%,rgba(255,255,255,0.14)_30%,transparent_54%,rgba(56,189,248,0.07)_100%)] dark:bg-[linear-gradient(135deg,rgba(255,255,255,0.12)_0%,transparent_34%,rgba(56,189,248,0.05)_100%)]"
                        />
                        <div className="relative flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                                {title}
                            </span>
                            <span
                                className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold shrink-0",
                                    BADGE_STYLE[tone],
                                )}
                            >
                                <span className={cn("h-1.5 w-1.5 rounded-full", DOT_BG[tone])} />
                                {statusLabel}
                            </span>
                        </div>
                        <p className="relative mt-1 text-[10.5px] leading-relaxed text-slate-700 dark:text-slate-300">
                            {description}
                        </p>
                    </div>,
                    document.body,
                )
                : null}
        </>
    );
}
