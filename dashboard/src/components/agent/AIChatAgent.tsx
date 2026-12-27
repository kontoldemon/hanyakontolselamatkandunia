"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Sparkles, Send, X, Loader2, Mic, MicOff, Trash2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useCapturedSessions, useDashboardStats, useLiveThreatLogs, useSensorOperations } from "@/lib/liveEvents";
import { useIntelStats } from "@/lib/intelStats";
import { useAgent } from "@/lib/AgentContext";
import type { AgentMessage } from "@/lib/agentActions";
import { parseActionsFromResponse, detectIntentActions } from "@/lib/agentActions";
import {
    buildAgentPromptContext,
    buildIntelligenceFactsJson,
    computeIntelligenceSnapshot,
} from "./buildAgentPromptContext";
import AgentMessageList, { buildOfflineFallbackMessage } from "./AgentMessageList";
import LiquidGlassFilter from "./LiquidGlassFilter";
import VoiceSpectrumBars from "./VoiceSpectrumBars";

const CHAT_CACHE_KEY = "cs_copilot_history_v1";
const MAX_CACHED_MESSAGES = 40;
const INITIAL_AI_MESSAGE: AgentMessage = {
    role: "ai",
    content: "Hi! I'm CloudSentinel AI. I can explain threats, navigate to attackers, block IPs, and control the dashboard for you. What would you like to do?",
};

export default function AIChatAgent() {
    const [isOpen, setIsOpen] = useState(false);
    const [hasUnread, setHasUnread] = useState(false);
    const [messages, setMessages] = useState<AgentMessage[]>([INITIAL_AI_MESSAGE]);
    const cacheLoadedRef = useRef(false);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [isMultiLine, setIsMultiLine] = useState(false);
    const [voiceError, setVoiceError] = useState<string | null>(null);
    const [loadingStartedAt, setLoadingStartedAt] = useState(0);
    const scrollRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const measureRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const recognitionRef = useRef<{ stop: () => void } | null>(null);
    const messagesRef = useRef<AgentMessage[]>(messages);
    const pathname = usePathname();
    const { executeAction, isExecuting } = useAgent();
    const lastAiMsgCountRef = useRef(1);

    const stats = useDashboardStats();
    const sessions = useCapturedSessions();
    const liveLogs = useLiveThreatLogs();
    const operations = useSensorOperations();
    const intelStats = useIntelStats(liveLogs, sessions);
    const activeIpCount = sessions.filter((s) => (s.status ?? "").toLowerCase() === "active").length;

    const topIps = sessions.slice(0, 8).map((s) => `${s.ip} (${s.country}, ${s.status})`).join(", ");

    const intelligenceSnapshot = useMemo(
        () => computeIntelligenceSnapshot(liveLogs, sessions, operations, stats, intelStats),
        [liveLogs, sessions, operations, stats, intelStats],
    );

    const intelligenceFactsJson = useMemo(
        () => buildIntelligenceFactsJson(intelStats, sessions, liveLogs, intelligenceSnapshot),
        [intelStats, sessions, liveLogs, intelligenceSnapshot],
    );

    const [focusIp, setFocusIp] = useState("");
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const updateFocusIp = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                const params = new URLSearchParams(window.location.search);
                const next = params.get("focusIp")?.trim() ?? "";
                setFocusIp((prev) => (prev === next ? prev : next));
            }, 0);
        };
        const patchHistoryForLocationChange = () => {
            const historyAny = window.history as History & { __cloudsentinelPatched?: boolean };
            if (historyAny.__cloudsentinelPatched) return;
            const wrap = (method: "pushState" | "replaceState") => {
                const original = window.history[method];
                window.history[method] = function (...args: Parameters<History[typeof method]>) {
                    const result = original.apply(this, args);
                    setTimeout(() => {
                        window.dispatchEvent(new Event("locationchange"));
                    }, 0);
                    return result;
                };
            };
            wrap("pushState");
            wrap("replaceState");
            historyAny.__cloudsentinelPatched = true;
        };
        patchHistoryForLocationChange();
        updateFocusIp();
        window.addEventListener("popstate", updateFocusIp);
        window.addEventListener("hashchange", updateFocusIp);
        window.addEventListener("locationchange", updateFocusIp);
        return () => {
            if (timer) clearTimeout(timer);
            window.removeEventListener("popstate", updateFocusIp);
            window.removeEventListener("hashchange", updateFocusIp);
            window.removeEventListener("locationchange", updateFocusIp);
        };
    }, [pathname]);
    const focusedSession = focusIp ? sessions.find((s) => s.ip === focusIp) : null;

    useEffect(() => {
        messagesRef.current = messages;
        if (!cacheLoadedRef.current) return;
        const persistable = messages
            .filter((m) => !m.streaming)
            .slice(-MAX_CACHED_MESSAGES);
        try {
            window.localStorage.setItem(CHAT_CACHE_KEY, JSON.stringify(persistable));
        } catch {
            // ignore storage quota errors
        }
    }, [messages]);

    useEffect(() => {
        const rafId = window.requestAnimationFrame(() => {
            try {
                const raw = window.localStorage.getItem(CHAT_CACHE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw) as unknown;
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        const valid = parsed.filter(
                            (m): m is AgentMessage =>
                                Boolean(m) &&
                                typeof m === "object" &&
                                ((m as AgentMessage).role === "user" || (m as AgentMessage).role === "ai") &&
                                typeof (m as AgentMessage).content === "string",
                        );
                        if (valid.length > 0) {
                            const restored = valid.map((m) => ({
                                ...m,
                                streaming: false,
                                actionState: m.actionState === "executing" ? "pending" : m.actionState,
                            }));
                            lastAiMsgCountRef.current = restored.filter((m) => m.role === "ai").length;
                            setMessages(restored);
                        }
                    }
                }
            } catch {
                // ignore invalid cached JSON
            } finally {
                cacheLoadedRef.current = true;
            }
        });
        return () => window.cancelAnimationFrame(rafId);
    }, []);

    const handleClearChat = useCallback(() => {
        setMessages([INITIAL_AI_MESSAGE]);
        lastAiMsgCountRef.current = 1;
        try {
            window.localStorage.removeItem(CHAT_CACHE_KEY);
        } catch {
            // ignore
        }
    }, []);

    const focusedSessionContext = focusedSession
        ? `\nCurrently Viewing Attacker Detail: IP=${focusedSession.ip}, Country=${focusedSession.countryName ?? focusedSession.country}, Client=${focusedSession.client}, HASSH=${focusedSession.fingerprint || "unknown"}, Status=${focusedSession.status}, ISP=${focusedSession.isp ?? "unknown"}, Events=${focusedSession.input?.length ?? 0}, Risk=${focusedSession.riskScore ?? 0}, Containment=${focusedSession.containmentAction ?? "none"}, MITRE=${(focusedSession.mitreTechniques ?? []).join(",") || "none"}`
        : "";

    useEffect(() => {
        const aiMsgCount = messages.filter((m) => m.role === "ai").length;
        if (aiMsgCount > lastAiMsgCountRef.current && !isOpen) {
            setHasUnread(true);
        }
        lastAiMsgCountRef.current = aiMsgCount;
    }, [messages, isOpen]);

    useEffect(() => {
        if (isOpen) {
            setHasUnread(false);
            const timer = setTimeout(() => inputRef.current?.focus(), 150);
            return () => clearTimeout(timer);
        }
    }, [isOpen]);

    const closeChat = useCallback(() => {
        setIsOpen(false);
        const active = document.activeElement;
        if (active instanceof HTMLElement && panelRef.current?.contains(active)) {
            active.blur();
        }
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        const onPointerDown = (event: PointerEvent) => {
            if (panelRef.current?.contains(event.target as Node)) return;
            closeChat();
        };
        document.addEventListener("pointerdown", onPointerDown);
        return () => document.removeEventListener("pointerdown", onPointerDown);
    }, [isOpen, closeChat]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && isOpen) {
                closeChat();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, closeChat]);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages, isLoading, isOpen]);

    const handleActionApprove = useCallback(
        async (msgIndex: number) => {
            const snapshotMsg = messagesRef.current[msgIndex];
            const actions = snapshotMsg?.actions ?? [];
            if (actions.length === 0) return;

            setMessages((prev) =>
                prev.map((m, i) => (i === msgIndex ? { ...m, actionState: "executing" as const } : m)),
            );

            for (const action of actions) {
                await executeAction(action);
            }

            const completionText = snapshotMsg?.postActionContent
                || (actions.length > 1 ? "All actions completed successfully." : "Action completed.");
            setMessages((prev) =>
                prev.map((m, i) => (i === msgIndex ? { ...m, actionState: "done" as const } : m)),
            );
            setMessages((prev) => [...prev, { role: "ai", content: completionText }]);
        },
        [executeAction],
    );

    const handleActionDeny = useCallback((msgIndex: number) => {
        setMessages((prev) =>
            prev.map((m, i) => (i === msgIndex ? { ...m, actionState: "denied" as const } : m)),
        );
        setMessages((prev) => [
            ...prev,
            { role: "ai", content: "Understood. I won't perform that action. Let me know if you need anything else." },
        ]);
    }, []);

    const toggleVoiceInput = useCallback(() => {
        setVoiceError(null);
        if (isListening && recognitionRef.current) {
            recognitionRef.current.stop();
            setIsListening(false);
            return;
        }
        const win = window as unknown as {
            SpeechRecognition?: new () => {
                lang: string;
                interimResults: boolean;
                continuous: boolean;
                onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
                onerror: ((e: { error?: string }) => void) | null;
                onend: (() => void) | null;
                start: () => void;
                stop: () => void;
            };
            webkitSpeechRecognition?: new () => {
                lang: string;
                interimResults: boolean;
                continuous: boolean;
                onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
                onerror: ((e: { error?: string }) => void) | null;
                onend: (() => void) | null;
                start: () => void;
                stop: () => void;
            };
        };
        const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
        if (!SpeechRec) {
            setVoiceError("Voice not supported in this browser");
            window.setTimeout(() => setVoiceError(null), 3500);
            return;
        }

        const baseInput = input.trim();
        const recognition = new SpeechRec();
        recognition.lang = "en-US";
        recognition.interimResults = true;
        recognition.continuous = false;

        recognition.onresult = (event) => {
            let finalText = "";
            let interimText = "";
            for (let i = 0; i < event.results.length; i++) {
                const res = event.results[i];
                const transcript = res[0]?.transcript ?? "";
                if (res.isFinal) {
                    finalText += transcript;
                } else {
                    interimText += transcript;
                }
            }
            const spoken = (finalText || interimText).trim();
            const nextVal = baseInput ? `${baseInput} ${spoken}` : spoken;
            setInput(nextVal);
        };
        recognition.onerror = (event) => {
            const code = event?.error ?? "unknown";
            const msg =
                code === "not-allowed" || code === "service-not-allowed"
                    ? "Mic permission denied"
                    : code === "no-speech"
                        ? "No speech detected"
                        : code === "audio-capture"
                            ? "No microphone found"
                            : code === "network"
                                ? "Voice service unavailable"
                                : `Voice error: ${code}`;
            setVoiceError(msg);
            setIsListening(false);
            window.setTimeout(() => setVoiceError(null), 4000);
        };
        recognition.onend = () => {
            setIsListening(false);
            recognitionRef.current = null;
        };

        recognitionRef.current = recognition;
        setIsListening(true);
        try {
            recognition.start();
        } catch {
            setVoiceError("Could not start microphone");
            setIsListening(false);
            recognitionRef.current = null;
            window.setTimeout(() => setVoiceError(null), 3500);
        }
    }, [isListening, input]);

    useEffect(() => {
        const el = inputRef.current;
        const mirror = measureRef.current;
        if (!el || !mirror) return;
        if (!input.trim()) {
            el.style.height = "32px";
            el.style.overflowY = "hidden";
            return;
        }
        const rawH = mirror.scrollHeight;
        const nextH = rawH <= 38 ? 32 : Math.min(rawH, 108);
        el.style.height = `${nextH}px`;
        el.style.overflowY = rawH > 108 ? "auto" : "hidden";

        const rafId = window.requestAnimationFrame(() => {
            if (!isMultiLine && (input.includes("\n") || rawH > 38)) {
                setIsMultiLine(true);
            } else if (isMultiLine && !input.includes("\n") && input.length < 28 && rawH <= 38) {
                setIsMultiLine(false);
            }
        });
        return () => window.cancelAnimationFrame(rafId);
    }, [input, isMultiLine]);

    useEffect(() => {
        return () => {
            recognitionRef.current?.stop();
        };
    }, []);

    async function handleSend() {
        if (!input.trim() || isLoading || isExecuting) return;

        const userMsg = input.trim();
        const startedAt = Date.now();
        const prevMessages = messagesRef.current;
        setInput("");
        setIsMultiLine(false);
        if (inputRef.current) inputRef.current.style.height = "32px";
        setLoadingStartedAt(startedAt);
        setIsLoading(true);

        const streamingPlaceholder: AgentMessage = {
            role: "ai",
            content: "",
            thinking: "",
            streaming: true,
            startedAt,
        };
        setMessages((prev) => [...prev, { role: "user", content: userMsg }, streamingPlaceholder]);

        const updateLastAi = (updater: (msg: AgentMessage) => AgentMessage) => {
            setMessages((prev) => {
                if (prev.length === 0) return prev;
                const lastIdx = prev.length - 1;
                const last = prev[lastIdx];
                if (last.role !== "ai") return prev;
                const next = [...prev];
                next[lastIdx] = updater(last);
                return next;
            });
        };

        const contextStr = buildAgentPromptContext({
            pathname,
            stats,
            sessions,
            activeIpCount,
            topIps,
            focusedSessionContext,
            intelligenceSnapshot,
            intelligenceFactsJson,
            messages: prevMessages,
            userMsg,
        });

        const finalizeMessage = (data: Record<string, unknown>) => {
            const rawResponse = String(data.response ?? "");
            const isOfflineResponse = rawResponse === "I am currently offline or cannot reach the LLM provider.";
            if (data.ok && rawResponse && !isOfflineResponse) {
                const { cleanText, postActionContent, actions: parsedActions } = parseActionsFromResponse(rawResponse);
                const isCasual = /^\s*(hi|hello|hey|yo|sup|what'?s?\s*up|good\s*(morning|afternoon|evening|night)|thanks|thank\s*you|ok|okay|cool|nice|great)\b/i.test(userMsg);
                const finalActions =
                    parsedActions.length > 0 ? parsedActions : (isCasual ? [] : detectIntentActions(userMsg, rawResponse, prevMessages));

                const rawUsage = data.usage as Record<string, unknown> | undefined;
                updateLastAi((prev) => ({
                    role: "ai",
                    content: cleanText,
                    postActionContent,
                    actions: finalActions.length > 0 ? finalActions : undefined,
                    actionState: finalActions.length > 0 ? "pending" : undefined,
                    thinking: typeof data.thinking === "string" ? data.thinking : prev.thinking,
                    model: typeof data.model === "string" ? data.model : prev.model,
                    thinkingMs: typeof data.thinking_ms === "number" ? data.thinking_ms : prev.thinkingMs,
                    totalMs: typeof data.total_ms === "number" ? data.total_ms : Math.max(1, Date.now() - startedAt),
                    tokensPerSec: typeof data.tokens_per_sec === "number" ? data.tokens_per_sec : undefined,
                    usage: rawUsage
                        ? {
                              inputTokens: Number(rawUsage.input_tokens ?? 0),
                              outputTokens: Number(rawUsage.output_tokens ?? 0),
                              thinkingTokens: Number(rawUsage.thinking_tokens ?? 0),
                              totalTokens: Number(rawUsage.total_tokens ?? 0),
                              estimated: Boolean(rawUsage.estimated),
                          }
                        : undefined,
                    streaming: false,
                    startedAt,
                }));
            } else if (data.error === "auth_failed") {
                updateLastAi(() => ({
                    role: "ai",
                    content: "Authentication failed. The configured CLOUDSENTINEL_ADMIN_TOKEN is invalid or mismatched. Please verify your admin token configuration.",
                    streaming: false,
                }));
            } else {
                updateLastAi(() => ({ ...buildOfflineFallbackMessage(userMsg, prevMessages), streaming: false }));
            }
        };

        try {
            const res = await fetch("/api/cloudsentinel/ai-chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ prompt: userMsg, context: contextStr, stream: true }),
            });

            const contentType = res.headers.get("content-type") ?? "";
            if (contentType.includes("application/x-ndjson") && res.body) {
                const reader = res.body.getReader();
                const decoder = new TextDecoder();
                let buffer = "";
                let sawDone = false;
                let accumulatedThinking = "";
                let accumulatedText = "";

                while (true) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    buffer += decoder.decode(value, { stream: true });
                    let nlIdx = buffer.indexOf("\n");
                    while (nlIdx !== -1) {
                        const line = buffer.slice(0, nlIdx).trim();
                        buffer = buffer.slice(nlIdx + 1);
                        if (line) {
                            try {
                                const evt = JSON.parse(line) as Record<string, unknown>;
                                if (evt.type === "thinking" && typeof evt.delta === "string") {
                                    accumulatedThinking += evt.delta;
                                    const nextThink = accumulatedThinking;
                                    updateLastAi((prev) => ({ ...prev, thinking: nextThink }));
                                } else if (evt.type === "text" && typeof evt.delta === "string") {
                                    accumulatedText += evt.delta;
                                    const nextText = accumulatedText
                                        .replace(/\[ACTION:[\s\S]*$/i, "")
                                        .replace(/<\/?post_action_explanation>/gi, "")
                                        .trimEnd();
                                    updateLastAi((prev) => ({
                                        ...prev,
                                        content: nextText,
                                        thinkingMs: prev.thinkingMs ?? Math.max(1, Date.now() - startedAt),
                                    }));
                                } else if (evt.type === "done") {
                                    sawDone = true;
                                    finalizeMessage(evt);
                                } else if (evt.type === "error") {
                                    sawDone = true;
                                    finalizeMessage({ ok: false, error: evt.error });
                                }
                            } catch {
                                // Ignore malformed partial NDJSON line
                            }
                        }
                        nlIdx = buffer.indexOf("\n");
                    }
                }
                if (!sawDone) {
                    finalizeMessage({
                        ok: Boolean(accumulatedText.trim()),
                        response: accumulatedText,
                        thinking: accumulatedThinking,
                        total_ms: Math.max(1, Date.now() - startedAt),
                    });
                }
            } else {
                const data = (await res.json()) as Record<string, unknown>;
                finalizeMessage(data);
            }
        } catch {
            updateLastAi(() => ({ ...buildOfflineFallbackMessage(userMsg, prevMessages), streaming: false }));
        } finally {
            setIsLoading(false);
        }
    }

    return (
        <>
            <LiquidGlassFilter id="cs-liquid-glass-lens" shape="circle" scale={14} />
            <LiquidGlassFilter id="cs-liquid-glass-panel" shape="rounded-rect" scale={9} />

            {/* Floating Launcher Button with Optical Edge Refraction (Liquid Glass) */}
            <button
                onClick={() => setIsOpen(true)}
                aria-label={hasUnread ? "Open CloudSentinel Copilot, new reply" : "Open CloudSentinel Copilot"}
                className={cn(
                    "fixed bottom-[calc(5rem_+_env(safe-area-inset-bottom))] md:bottom-6 right-4 md:right-6 z-[75] w-12 h-12 md:w-13 md:h-13 rounded-full bg-white/[0.12] dark:bg-black/[0.22] border border-white/60 dark:border-white/18 shadow-[0_8px_24px_rgba(15,23,42,0.16),0_2px_6px_rgba(15,23,42,0.08),inset_0_1.5px_1.5px_rgba(255,255,255,0.75),inset_0_-2px_4px_rgba(59,130,246,0.14),inset_2px_0_4px_rgba(244,63,94,0.08),inset_-2px_0_4px_rgba(6,182,212,0.12)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.48),inset_0_1px_1px_rgba(255,255,255,0.2),inset_0_-1.5px_3px_rgba(59,130,246,0.08)] flex items-center justify-center text-slate-800 dark:text-white group transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-visible",
                    isOpen
                        ? "opacity-0 scale-75 translate-y-2 pointer-events-none"
                        : "opacity-100 scale-100 translate-y-0 pointer-events-auto hover:scale-105 active:scale-95 hover:border-white/80 dark:hover:border-white/30"
                )}
                style={{
                    backdropFilter: "url(#cs-liquid-glass-lens) blur(0.6px) saturate(140%)",
                    WebkitBackdropFilter: "blur(1.5px) saturate(140%)",
                }}
            >
                {/* Curved specular highlight arc */}
                <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_22%,rgba(255,255,255,0.62)_0%,rgba(255,255,255,0.08)_38%,transparent_65%)] dark:bg-[radial-gradient(circle_at_30%_22%,rgba(255,255,255,0.16)_0%,rgba(255,255,255,0.03)_36%,transparent_62%)] pointer-events-none" />
                {/* Bottom caustic bounce glint */}
                <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_70%_84%,rgba(59,130,246,0.22)_0%,transparent_48%)] dark:bg-[radial-gradient(circle_at_70%_84%,rgba(59,130,246,0.12)_0%,transparent_48%)] pointer-events-none" />
                {/* Crisp hairline glass rim */}
                <div className="absolute inset-[1px] rounded-full border border-white/40 dark:border-white/10 pointer-events-none" />
                <Sparkles size={20} className="relative z-10 text-blue-500 dark:text-blue-400 drop-shadow-[0_0_8px_rgba(59,130,246,0.55)]" />
                {hasUnread && (
                    <span className="absolute -top-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-rose-500 ring-2 ring-white/90 dark:ring-[#0a0a0a] shadow-[0_0_8px_rgba(244,63,94,0.8)] animate-pulse z-20" />
                )}
            </button>

            {/* Chat Panel Window with Distinct Slide-Up from Below */}
            <div
                ref={panelRef}
                className={cn(
                    "fixed bottom-[calc(5rem_+_env(safe-area-inset-bottom))] md:bottom-6 right-4 md:right-6 z-[75] bg-slate-900/[0.06] dark:bg-black/[0.34] max-md:bg-white/95 max-md:dark:bg-[#0a0a0a]/95 border border-white/55 dark:border-white/15 shadow-[0_24px_50px_rgba(15,23,42,0.16),0_4px_12px_rgba(15,23,42,0.08),inset_0_1.5px_1.5px_rgba(255,255,255,0.55),inset_2px_0_5px_rgba(244,63,94,0.06),inset_-2px_0_5px_rgba(6,182,212,0.09)] dark:shadow-[0_24px_50px_rgba(0,0,0,0.55),inset_0_1px_1px_rgba(255,255,255,0.14)] rounded-2xl flex flex-col overflow-hidden origin-bottom transition-all duration-350 ease-[cubic-bezier(0.16,1,0.3,1)] w-[calc(100vw-32px)] md:w-96 h-[500px] max-h-[75dvh]",
                    isOpen
                        ? "opacity-100 scale-100 translate-y-0 pointer-events-auto"
                        : "opacity-0 scale-95 translate-y-14 pointer-events-none"
                )}
                style={{
                    backdropFilter: "url(#cs-liquid-glass-panel) blur(1px) saturate(140%)",
                    WebkitBackdropFilter: "blur(1.5px) saturate(140%)",
                }}
            >
            {/* Subtle light specular shine on top rim */}
            <div className="absolute top-0 left-0 right-0 h-16 bg-gradient-to-b from-white/12 dark:from-white/8 to-transparent pointer-events-none rounded-t-2xl" />

            <div className="relative px-3.5 py-2.5 bg-slate-100/60 dark:bg-black/[0.15] border-b border-slate-200/80 dark:border-white/15 flex justify-between items-center shrink-0">
                <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-blue-500/20 border border-blue-400/40 text-blue-400 shadow-[0_0_12px_rgba(59,130,246,0.3)]">
                        <Sparkles size={14} className="text-blue-400" />
                    </div>
                    <div className="flex flex-col leading-tight">
                        <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-xs tracking-tight text-slate-900 dark:text-white">CloudSentinel Copilot</span>
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        </div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">AI Security Defense</span>
                    </div>
                    {isExecuting && (
                        <span className="flex items-center gap-1 text-[10px] font-medium bg-blue-500/20 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-full border border-blue-400/30">
                            <Loader2 size={10} className="animate-spin" />
                            Mitigating
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-0.5">
                    {messages.length > 1 && (
                        <button
                            type="button"
                            onClick={handleClearChat}
                            disabled={isLoading || isExecuting}
                            className="flex h-9 w-9 shrink-0 items-center justify-center hover:bg-rose-500/10 text-slate-400 hover:text-rose-500 dark:text-slate-400 dark:hover:text-rose-400 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                            aria-label="Clear chat history"
                            title="Clear cached chat history"
                        >
                            <Trash2 size={13.5} />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={closeChat}
                        className="flex h-9 w-9 shrink-0 items-center justify-center hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
                        aria-label="Close copilot"
                    >
                        <X size={14} />
                    </button>
                </div>
            </div>

            <AgentMessageList
                scrollRef={scrollRef}
                messages={messages}
                isLoading={isLoading}
                loadingStartedAt={loadingStartedAt}
                isExecuting={isExecuting}
                onApprove={handleActionApprove}
                onDeny={handleActionDeny}
            />

                    <div className="relative p-2.5 bg-white/[0.06] dark:bg-black/[0.15] border-t border-white/30 dark:border-white/15 shrink-0">
                        <div
                            className={cn(
                                "flex rounded-2xl border bg-white/45 dark:bg-black/30 pl-3.5 pr-1.5 transition-[border-color,box-shadow,background-color,padding] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.08)] backdrop-blur-sm",
                                isMultiLine ? "flex-col items-stretch gap-1 pt-2 pb-1.5" : "flex-row items-center gap-1.5 py-1",
                                isListening
                                    ? "border-rose-400/60 ring-1 ring-rose-400/30"
                                    : voiceError
                                        ? "border-rose-400/70"
                                        : "border-white/45 dark:border-white/20 focus-within:border-blue-500/60",
                            )}
                        >
                            <div className={cn("relative min-w-0", isMultiLine ? "w-full" : "flex-1")}>
                                <div
                                    ref={measureRef}
                                    aria-hidden="true"
                                    className={cn(
                                        "invisible pointer-events-none absolute left-0 right-0 top-0 -z-10 whitespace-pre-wrap break-words text-xs leading-[20px] min-h-[32px]",
                                        isMultiLine ? "py-1 pr-2" : "py-[6px]",
                                    )}
                                >
                                    {input ? (input.endsWith("\n") ? `${input}\u200b` : input) : "\u200b"}
                                </div>
                                <textarea
                                    ref={inputRef}
                                    rows={1}
                                    value={input}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setInput(val);
                                        if (!val.trim()) {
                                            setIsMultiLine(false);
                                        }
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSend();
                                            setIsMultiLine(false);
                                        }
                                    }}
                                    placeholder={voiceError ?? (isListening ? "Listening..." : isExecuting ? "Agent is working..." : "Ask or command the agent...")}
                                    disabled={isExecuting}
                                    className={cn(
                                        "w-full min-w-0 bg-transparent border-0 text-xs leading-[20px] outline-none text-slate-900 dark:text-white disabled:opacity-50 resize-none overscroll-contain terminal-scrollbar block text-left transition-[height] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                                        isMultiLine ? "py-1 pr-2" : "py-[6px]",
                                        voiceError
                                            ? "placeholder:text-rose-500 dark:placeholder:text-rose-400"
                                            : "placeholder:text-slate-500 dark:placeholder:text-slate-400",
                                    )}
                                    style={{ height: "32px", minHeight: "32px", maxHeight: "108px", overflowY: "hidden" }}
                                />
                            </div>
                            <div className={cn("flex items-center gap-1.5 shrink-0", isMultiLine && "justify-end")}>
                                {isListening && (
                                    <VoiceSpectrumBars active={isListening} barCount={10} />
                                )}
                                <button
                                    type="button"
                                    onClick={toggleVoiceInput}
                                    disabled={isExecuting || isLoading}
                                    aria-label={isListening ? "Stop voice input" : "Start voice input"}
                                    title={isListening ? "Stop listening" : "Voice input"}
                                    className={cn(
                                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95 disabled:opacity-40 cursor-pointer",
                                        isListening
                                            ? "bg-rose-500 text-white shadow-[0_0_10px_rgba(244,63,94,0.45)] animate-pulse"
                                            : "text-slate-500 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 hover:text-blue-600 dark:hover:text-blue-400",
                                    )}
                                >
                                    {isListening ? <MicOff size={15} /> : <Mic size={15} />}
                                </button>
                                {input.trim().length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            void handleSend();
                                            setIsMultiLine(false);
                                            if (inputRef.current) {
                                                inputRef.current.style.height = "32px";
                                                inputRef.current.style.overflowY = "hidden";
                                            }
                                        }}
                                        disabled={isLoading || isExecuting}
                                        aria-label="Send message"
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white transition-all active:scale-95 bg-blue-600 hover:bg-blue-500 shadow-[0_0_10px_rgba(37,99,235,0.4)] disabled:opacity-50 animate-in zoom-in-75 fade-in duration-150 cursor-pointer"
                                    >
                                        <Send size={14} className="translate-y-[0.5px]" />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
        </div>
        </>
    );
}
