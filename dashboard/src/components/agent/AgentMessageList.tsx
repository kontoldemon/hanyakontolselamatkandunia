"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import { Check, Copy, Loader2, ShieldCheck, ShieldX, Zap } from "lucide-react";
import { detectIntentActions, type AgentMessage } from "@/lib/agentActions";
import ThinkingBlock, { formatDuration, formatTokens } from "./ThinkingBlock";

export function buildOfflineFallbackMessage(userMsg: string, history: AgentMessage[]): AgentMessage {
    const offlineActions = detectIntentActions(userMsg, "", history);
    const isCasual = /^\s*(hi|hello|hey|yo|sup|what'?s?\s*up|good\s*(morning|afternoon|evening|night))\b/i.test(userMsg);
    const isThanks = /^\s*(thanks|thank\s*you|ty)\b/i.test(userMsg);

    if (offlineActions.length > 0) {
        return {
            role: "ai",
            content: "I couldn't reach the backend LLM service, but I've detected your command locally! What action would you like to take?",
            actions: offlineActions,
            actionState: "pending",
        };
    }
    if (isCasual) {
        return {
            role: "ai",
            content: "Hi there! I'm operating in offline mode right now, but I'm ready to assist. You can ask me to do things like 'go to sessions' or 'switch to dark mode'!",
        };
    }
    if (isThanks) {
        return {
            role: "ai",
            content: "You're very welcome! Let me know if you want me to navigate or perform any other dashboard actions.",
        };
    }
    return {
        role: "ai",
        content: "I couldn't reach the backend LLM service. (Offline Mode: you can still type commands like 'go to sessions' or 'block [IP]')",
    };
}

function formatAiText(text: string) {
    const clean = text.replace(/—/g, "-");
    const parts = clean.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) {
            return <strong key={i} className="font-bold">{part.slice(2, -2)}</strong>;
        }
        return part;
    });
}

function MessageMetaBar({ msg }: { msg: AgentMessage }) {
    const [copied, setCopied] = useState(false);
    const hasMeta = Boolean(msg.totalMs || msg.thinkingMs || (msg.usage && msg.usage.totalTokens > 0));
    if (!hasMeta) return null;

    const usage = msg.usage;
    const totalTokens = usage?.totalTokens ?? 0;
    const outTokens = usage?.outputTokens ?? 0;
    const thinkTokens = usage?.thinkingTokens ?? 0;
    const inTokens = usage?.inputTokens ?? 0;
    const pureOut = Math.max(0, outTokens - thinkTokens);
    const usageTitle = usage?.estimated
        ? `Estimated tokens (in ~${inTokens}, think ~${thinkTokens}, out ~${pureOut})`
        : `Input ${inTokens} | Thinking ${thinkTokens} | Output ${pureOut} | Total ${totalTokens}`;

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(msg.content);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
        } catch {
            // Clipboard unavailable
        }
    };

    return (
        <div className="flex flex-nowrap items-center gap-x-2.5 px-1 pt-0.5 text-[10px] tabular-nums whitespace-nowrap text-slate-500 dark:text-slate-400">
            <button
                type="button"
                onClick={handleCopy}
                aria-label="Copy response"
                title="Copy"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200 transition-colors"
            >
                {copied ? <Check size={11} /> : <Copy size={11} />}
            </button>
            {msg.totalMs && msg.totalMs > 0 ? (
                <span title={msg.thinkingMs ? `Thought ${formatDuration(msg.thinkingMs)} | Total ${formatDuration(msg.totalMs)}` : "Total response time"}>
                    <strong className="font-medium text-slate-700 dark:text-slate-300">{formatDuration(msg.totalMs)}</strong>
                </span>
            ) : null}
            {usage && totalTokens > 0 ? (
                <span title={usageTitle} className="cursor-help">
                    <strong className="font-medium text-slate-700 dark:text-slate-300">
                        {usage.estimated ? "~" : ""}
                        {formatTokens(totalTokens)}
                    </strong>{" "}
                    tok
                </span>
            ) : null}
            {msg.tokensPerSec && msg.tokensPerSec > 0 ? (
                <span title="Output throughput">
                    <strong className="font-medium text-slate-700 dark:text-slate-300">
                        {Math.round(msg.tokensPerSec)}
                    </strong>{" "}
                    tok/s
                </span>
            ) : null}
        </div>
    );
}

interface AgentMessageListProps {
    scrollRef: RefObject<HTMLDivElement | null>;
    messages: AgentMessage[];
    isLoading: boolean;
    loadingStartedAt?: number;
    isExecuting: boolean;
    onApprove: (msgIndex: number) => void;
    onDeny: (msgIndex: number) => void;
}

export default function AgentMessageList({
    scrollRef,
    messages,
    isLoading,
    loadingStartedAt = 0,
    isExecuting,
    onApprove,
    onDeny,
}: AgentMessageListProps) {
    const hasStreamingAi = messages.some((m) => m.role === "ai" && m.streaming);
    const [scrollEdges, setScrollEdges] = useState({ top: false, bottom: false });

    const updateScrollEdges = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        const canScrollUp = el.scrollTop > 4;
        const canScrollDown = el.scrollHeight - el.scrollTop - el.clientHeight > 4;
        setScrollEdges((prev) =>
            prev.top === canScrollUp && prev.bottom === canScrollDown
                ? prev
                : { top: canScrollUp, bottom: canScrollDown },
        );
    }, [scrollRef]);

    useEffect(() => {
        const rafId = window.requestAnimationFrame(updateScrollEdges);
        const el = scrollRef.current;
        if (!el || typeof ResizeObserver === "undefined") {
            return () => window.cancelAnimationFrame(rafId);
        }
        const observer = new ResizeObserver(updateScrollEdges);
        observer.observe(el);
        return () => {
            window.cancelAnimationFrame(rafId);
            observer.disconnect();
        };
    }, [messages, isLoading, scrollRef, updateScrollEdges]);

    return (
        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            <div
                aria-hidden="true"
                className={`pointer-events-none absolute top-0 left-0 right-0 z-10 h-6 bg-gradient-to-b from-slate-900/18 via-slate-900/[0.06] to-transparent dark:from-black/55 dark:via-black/20 dark:to-transparent transition-opacity duration-200 ${
                    scrollEdges.top ? "opacity-100" : "opacity-0"
                }`}
            />
            <div
                ref={scrollRef}
                onScroll={updateScrollEdges}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-3 bg-transparent terminal-scrollbar"
            >
            {messages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div className="max-w-[90%] flex flex-col gap-1.5">
                        {msg.role === "ai" && (msg.streaming || msg.thinking || msg.thinkingMs) ? (
                            <div className="px-1">
                                <ThinkingBlock
                                    thinkingText={msg.thinking}
                                    active={Boolean(msg.streaming && !msg.content.trim())}
                                    startedAt={msg.startedAt ?? loadingStartedAt}
                                    thinkingMs={msg.thinkingMs}
                                />
                            </div>
                        ) : null}

                        {(msg.role === "user" || msg.content.trim().length > 0 || !msg.streaming) && (
                            <div
                                className={`whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed text-left ${
                                    msg.role === "user"
                                        ? "bg-blue-600 dark:bg-blue-600 text-white rounded-br-xs shadow-[0_4px_16px_rgba(37,99,235,0.35),inset_0_1px_1px_rgba(255,255,255,0.3)] font-medium"
                                        : "bg-white/95 dark:bg-black/50 border border-slate-300/80 dark:border-white/20 text-slate-900 dark:text-slate-100 rounded-bl-xs shadow-[0_4px_12px_rgba(15,23,42,0.08)] backdrop-blur-md"
                                }`}
                            >
                                {formatAiText(msg.content)}
                            </div>
                        )}

                        {msg.role === "ai" && !msg.streaming && <MessageMetaBar msg={msg} />}

                        {msg.actions && msg.actions.length > 0 && (
                            <div className="space-y-2 mt-1">
                                {msg.actions.map((action, ai) => (
                                    <div
                                        key={ai}
                                        className="bg-white/95 dark:bg-black/40 border border-slate-300/80 dark:border-white/15 rounded-xl p-3 shadow-sm backdrop-blur-md flex items-start gap-2.5 text-left"
                                    >
                                        <Zap size={14} className="text-amber-500 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-[11.5px] font-semibold text-slate-800 dark:text-slate-200">
                                                {action.label}
                                            </p>
                                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                                {action.description}
                                            </p>
                                        </div>
                                    </div>
                                ))}

                                {msg.actionState === "pending" && (
                                    <div className="flex items-center gap-2 mt-2 pl-1">
                                        <button
                                            onClick={() => onApprove(i)}
                                            disabled={isExecuting}
                                            className="flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-500 transition-all disabled:opacity-50 shadow-[0_0_10px_rgba(37,99,235,0.3)]"
                                        >
                                            <ShieldCheck size={12} />
                                            {msg.actions.length > 1 ? "Allow All" : "Allow"}
                                        </button>
                                        <button
                                            onClick={() => onDeny(i)}
                                            disabled={isExecuting}
                                            className="flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 text-[11px] font-semibold hover:bg-slate-200 dark:hover:bg-white/10 transition-colors disabled:opacity-50 border border-slate-200 dark:border-white/10"
                                        >
                                            <ShieldX size={12} />
                                            {msg.actions.length > 1 ? "Deny All" : "Deny"}
                                        </button>
                                    </div>
                                )}

                                {msg.actionState === "executing" && (
                                    <div className="flex items-center gap-2 mt-2 pl-1 text-[11px] text-blue-600 dark:text-blue-400 font-medium">
                                        <Loader2 size={12} className="animate-spin" />
                                        Executing {msg.actions.length > 1 ? "actions" : "action"}...
                                    </div>
                                )}

                                {msg.actionState === "done" && (
                                    <div className="flex items-center gap-2 mt-2 pl-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                        <ShieldCheck size={12} />
                                        {msg.actions.length > 1 ? "Actions completed" : "Action completed"}
                                    </div>
                                )}

                                {msg.actionState === "denied" && (
                                    <div className="flex items-center gap-2 mt-2 pl-1 text-[11px] text-slate-400 font-medium">
                                        <ShieldX size={12} />
                                        {msg.actions.length > 1 ? "Actions declined" : "Action declined"}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            ))}
            {isLoading && !hasStreamingAi && (
                <div className="flex justify-start">
                    <div className="bg-white/80 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/15 rounded-2xl rounded-bl-xs px-3.5 py-2 shadow-xs backdrop-blur-xl">
                        <ThinkingBlock active={true} startedAt={loadingStartedAt} />
                    </div>
                </div>
            )}
            </div>
            <div
                aria-hidden="true"
                className={`pointer-events-none absolute bottom-0 left-0 right-0 z-10 h-6 bg-gradient-to-t from-slate-900/18 via-slate-900/[0.06] to-transparent dark:from-black/55 dark:via-black/20 dark:to-transparent transition-opacity duration-200 ${
                    scrollEdges.bottom ? "opacity-100" : "opacity-0"
                }`}
            />
        </div>
    );
}
