"use client";

import { useEffect, useRef } from "react";

interface VoiceSpectrumBarsProps {
    active: boolean;
    barCount?: number;
}

/**
 * Compact live audio waveform/spectrum visualizer drawn from the user's real
 * microphone input via Web Audio AnalyserNode while voice dictation is active.
 */
export default function VoiceSpectrumBars({ active, barCount = 14 }: VoiceSpectrumBarsProps) {
    const barRefs = useRef<Array<HTMLSpanElement | null>>([]);

    useEffect(() => {
        if (!active) return;

        let cancelled = false;
        let rafId = 0;
        let stream: MediaStream | null = null;
        let audioCtx: AudioContext | null = null;
        let analyser: AnalyserNode | null = null;
        let freqData: Uint8Array<ArrayBuffer> | null = null;

        const animate = () => {
            if (cancelled) return;

            if (analyser && freqData) {
                analyser.getByteFrequencyData(freqData);
                const step = Math.max(1, Math.floor(freqData.length / barCount));
                const center = (barCount - 1) / 2;
                for (let i = 0; i < barCount; i++) {
                    const el = barRefs.current[i];
                    if (!el) continue;
                    const idx = Math.min(freqData.length - 1, i * step + 1);
                    const raw = freqData[idx] / 255;
                    // Noise gate: stay calm/flat in silence; only react to actual voice
                    const gated = raw > 0.09 ? (raw - 0.09) / 0.91 : 0;
                    const edgeWeight = 1 - (Math.abs(i - center) / (center + 1)) * 0.4;
                    const level = Math.max(0.14, Math.min(1, gated * 1.45 * edgeWeight));
                    el.style.transform = `scaleY(${level.toFixed(3)})`;
                }
            } else {
                // Keep bars calm & still until real microphone audio stream is ready
                for (let i = 0; i < barCount; i++) {
                    const el = barRefs.current[i];
                    if (!el) continue;
                    el.style.transform = "scaleY(0.14)";
                }
            }

            rafId = window.requestAnimationFrame(animate);
        };

        rafId = window.requestAnimationFrame(animate);

        if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
            navigator.mediaDevices
                .getUserMedia({ audio: true })
                .then((mediaStream) => {
                    if (cancelled) {
                        mediaStream.getTracks().forEach((t) => t.stop());
                        return;
                    }
                    stream = mediaStream;
                    const Ctor =
                        window.AudioContext ||
                        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                    if (!Ctor) return;
                    audioCtx = new Ctor();
                    const source = audioCtx.createMediaStreamSource(mediaStream);
                    analyser = audioCtx.createAnalyser();
                    analyser.fftSize = 64;
                    analyser.smoothingTimeConstant = 0.72;
                    source.connect(analyser);
                    freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
                })
                .catch(() => {
                    // Keep smooth fallback wave if mic stream cannot be tapped separately
                });
        }

        return () => {
            cancelled = true;
            window.cancelAnimationFrame(rafId);
            if (stream) {
                stream.getTracks().forEach((t) => t.stop());
            }
            if (audioCtx) {
                void audioCtx.close().catch(() => {});
            }
        };
    }, [active, barCount]);

    if (!active) return null;

    return (
        <div
            aria-hidden="true"
            className="pointer-events-none flex items-center gap-[2.5px] h-5 px-2 rounded-full bg-rose-500/10 border border-rose-500/20"
        >
            {Array.from({ length: barCount }).map((_, idx) => (
                <span
                    key={idx}
                    ref={(el) => {
                        barRefs.current[idx] = el;
                    }}
                    className="w-[2px] h-4 rounded-full bg-gradient-to-t from-rose-500 via-pink-400 to-blue-400 origin-center transition-transform duration-75"
                    style={{ transform: "scaleY(0.2)" }}
                />
            ))}
        </div>
    );
}
