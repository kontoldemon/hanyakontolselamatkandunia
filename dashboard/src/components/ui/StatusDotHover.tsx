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
                            backdropFilter: "url(#cs-liquid-glass-status) blur(1px) saturate(140%)",
                            WebkitBackdropFilter: "blur(1.5px) saturate(140%)",
                        }}
                        className="fixed z-[500] rounded-2xl border border-white/55 dark:border-white/15 bg-slate-900/[0.06] dark:bg-black/[0.34] px-3 py-2.5 text-slate-900 dark:text-slate-100 shadow-[0_24px_50px_rgba(15,23,42,0.16),0_4px_12px_rgba(15,23,42,0.08),inset_0_1.5px_1.5px_rgba(255,255,255,0.55),inset_2px_0_5px_rgba(244,63,94,0.06),inset_-2px_0_5px_rgba(6,182,212,0.09)] dark:shadow-[0_16px_38px_rgba(0,0,0,0.5),inset_0_1px_1px_rgba(255,255,255,0.14)] animate-in fade-in zoom-in-95 duration-150"
                    >
                        <div className="flex items-center justify-between gap-2">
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
                        <p className="mt-1 text-[10.5px] leading-relaxed text-slate-700 dark:text-slate-300">
                            {description}
                        </p>
                    </div>,
                    document.body,
                )
                : null}
        </>
    );
}
