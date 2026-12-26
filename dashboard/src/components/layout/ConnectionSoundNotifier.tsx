"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveThreatLogs } from "@/lib/liveEvents";

export const SOUND_STORAGE_KEY = "cs_sound_notify_enabled";
export const SOUND_CHANGED_EVENT = "cs:sound-notify-changed";
const COOLDOWN_MS = 1500;

function playSoftNote(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    gainPeak: number,
    cutoffHz: number,
    delaySec = 0,
) {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    // Warm sine routed through a low-pass filter to eliminate harsh high-Hz ringing
    osc.type = "sine";
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + durationSec);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoffHz, now);
    filter.Q.setValueAtTime(0.7, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.03);
}

export function playConnectChime(ctx?: AudioContext | null) {
    const activeCtx = ctx ?? createOrResumeAudioContext();
    if (!activeCtx) return;
    // Warm, soft ascending two-note pop (D4 -> G4, filtered below 900 Hz)
    playSoftNote(activeCtx, 293.66, 311.13, 0.14, 0.09, 900, 0);
    playSoftNote(activeCtx, 392.0, 415.3, 0.2, 0.075, 950, 0.075);
}

export function playCloseChime(ctx?: AudioContext | null) {
    const activeCtx = ctx ?? createOrResumeAudioContext();
    if (!activeCtx) return;
    // Muted, soft descending close tap (C4 -> G3, filtered below 650 Hz)
    playSoftNote(activeCtx, 261.63, 196.0, 0.18, 0.08, 650, 0);
}

function createOrResumeAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
    }
    return ctx;
}

export function readSoundNotifyEnabled(): boolean {
    if (typeof window === "undefined") return true;
    try {
        return window.localStorage.getItem(SOUND_STORAGE_KEY) !== "0";
    } catch {
        return true;
    }
}

export function setSoundNotifyEnabled(next: boolean): void {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(SOUND_STORAGE_KEY, next ? "1" : "0");
    } catch {
        // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(SOUND_CHANGED_EVENT, { detail: next }));
    if (next) {
        playConnectChime();
    }
}

/**
 * Headless listener mounted in AppShell that plays subtle Web Audio API chimes
 * when a new attacker connects or closes an SSH/HTTP session.
 * Toggle is controlled from Settings -> Connection Sound Alerts.
 */
export default function ConnectionSoundNotifier() {
    const liveLogs = useLiveThreatLogs();
    const [enabled, setEnabled] = useState(true);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const seenIdsRef = useRef<Set<string>>(new Set());
    const initializedRef = useRef(false);
    const lastConnectAtRef = useRef(0);
    const lastCloseAtRef = useRef(0);

    const ensureAudioCtx = useCallback((): AudioContext | null => {
        if (typeof window === "undefined") return null;
        if (!audioCtxRef.current) {
            const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctor) return null;
            audioCtxRef.current = new Ctor();
        }
        if (audioCtxRef.current.state === "suspended") {
            void audioCtxRef.current.resume().catch(() => {});
        }
        return audioCtxRef.current;
    }, []);

    useEffect(() => {
        const rafId = window.requestAnimationFrame(() => {
            setEnabled(readSoundNotifyEnabled());
        });

        const onChanged = (event: Event) => {
            const custom = event as CustomEvent<boolean>;
            if (typeof custom.detail === "boolean") {
                setEnabled(custom.detail);
            } else {
                setEnabled(readSoundNotifyEnabled());
            }
        };

        const unlock = () => {
            ensureAudioCtx();
            window.removeEventListener("pointerdown", unlock);
            window.removeEventListener("keydown", unlock);
        };

        window.addEventListener(SOUND_CHANGED_EVENT, onChanged);
        window.addEventListener("pointerdown", unlock, { passive: true });
        window.addEventListener("keydown", unlock, { passive: true });

        return () => {
            window.cancelAnimationFrame(rafId);
            window.removeEventListener(SOUND_CHANGED_EVENT, onChanged);
            window.removeEventListener("pointerdown", unlock);
            window.removeEventListener("keydown", unlock);
        };
    }, [ensureAudioCtx]);

    useEffect(() => {
        if (!initializedRef.current) {
            for (const log of liveLogs) {
                seenIdsRef.current.add(log.id);
            }
            if (liveLogs.length > 0) {
                initializedRef.current = true;
            }
            return;
        }

        const now = Date.now();
        let shouldPlayConnect = false;
        let shouldPlayClose = false;

        for (const log of liveLogs) {
            if (seenIdsRef.current.has(log.id)) continue;
            seenIdsRef.current.add(log.id);

            if (log.epochMs > 0 && now - log.epochMs > 45_000) continue;

            const payload = (log.payload ?? "").toLowerCase();
            if (
                payload.includes("session.connect") ||
                log.type === "SSH_AUTH_FAIL" ||
                payload.startsWith("get http") ||
                payload.startsWith("post http")
            ) {
                shouldPlayConnect = true;
            } else if (payload.includes("session.closed")) {
                shouldPlayClose = true;
            }
        }

        if (!enabled) return;
        const ctx = audioCtxRef.current;
        if (!ctx || ctx.state !== "running") return;

        if (shouldPlayConnect && now - lastConnectAtRef.current >= COOLDOWN_MS) {
            lastConnectAtRef.current = now;
            playConnectChime(ctx);
        } else if (shouldPlayClose && now - lastCloseAtRef.current >= COOLDOWN_MS) {
            lastCloseAtRef.current = now;
            playCloseChime(ctx);
        }

        if (seenIdsRef.current.size > 4000) {
            seenIdsRef.current = new Set(liveLogs.map((l) => l.id));
        }
    }, [liveLogs, enabled]);

    return null;
}
