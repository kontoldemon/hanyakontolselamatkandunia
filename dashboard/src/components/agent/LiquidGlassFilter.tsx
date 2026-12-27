"use client";

import { useEffect, useState } from "react";

type LensShape = "circle" | "rounded-rect";

/**
 * Generates an RG XY normal displacement map for SVG feDisplacementMap so
 * content passing behind the curved glass rim bends like thick optical glass.
 */
function buildLensDisplacementDataUrl(shape: LensShape, size = 128): string {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const half = size / 2;

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = (x + 0.5 - half) / half;
            const dy = (y + 0.5 - half) / half;

            let rx = 0;
            let ry = 0;

            if (shape === "circle") {
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > 0.45 && dist <= 1.0) {
                    const t = (dist - 0.45) / 0.55;
                    const strength = Math.pow(Math.sin(t * Math.PI * 0.5), 1.6);
                    const inv = 1 / (dist || 1);
                    rx = -dx * inv * strength;
                    ry = -dy * inv * strength;
                }
            } else {
                // Rounded-rect SDF bezel for panels & tooltips:
                // keep the interior ~88% crystal clear and bend strictly along the outer ~6% rim.
                const radius = 0.1;
                const b = 1.0 - radius;
                const qx = Math.abs(dx) - b;
                const qy = Math.abs(dy) - b;
                const ox = Math.max(qx, 0);
                const oy = Math.max(qy, 0);
                const outside = Math.sqrt(ox * ox + oy * oy);
                const inside = Math.min(Math.max(qx, qy), 0);
                const sdf = outside + inside - radius; // negative inside, 0 at border

                const rimWidth = 0.045;
                if (sdf > -rimWidth && sdf <= 0.0) {
                    const t = (sdf + rimWidth) / rimWidth; // 0 inner edge -> 1 outer rim
                    const strength = Math.pow(Math.sin(t * Math.PI * 0.5), 2.4);
                    let nx = 0;
                    let ny = 0;
                    if (outside > 0.0001) {
                        nx = (ox / outside) * Math.sign(dx);
                        ny = (oy / outside) * Math.sign(dy);
                    } else if (Math.abs(dx) > Math.abs(dy)) {
                        nx = Math.sign(dx);
                    } else {
                        ny = Math.sign(dy);
                    }
                    rx = -nx * strength;
                    ry = -ny * strength;
                }
            }

            const idx = (y * size + x) * 4;
            data[idx] = Math.round(128 + rx * 127);
            data[idx + 1] = Math.round(128 + ry * 127);
            data[idx + 2] = 128;
            data[idx + 3] = 255;
        }
    }

    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL("image/png");
}

interface LiquidGlassFilterProps {
    id?: string;
    shape?: LensShape;
    scale?: number;
}

export default function LiquidGlassFilter({
    id = "cs-liquid-glass-lens",
    shape = "circle",
    scale = 22,
}: LiquidGlassFilterProps) {
    const [mapUrl, setMapUrl] = useState<string>("");

    useEffect(() => {
        const rafId = window.requestAnimationFrame(() => {
            const url = buildLensDisplacementDataUrl(shape, shape === "circle" ? 96 : 160);
            if (url) {
                setMapUrl(url);
            }
        });
        return () => window.cancelAnimationFrame(rafId);
    }, [shape]);

    if (!mapUrl) return null;

    const scaleR = scale;
    const scaleG = Math.max(0.5, scale - 0.5);
    const scaleB = Math.max(0.5, scale - 1.0);

    return (
        <svg
            width="0"
            height="0"
            aria-hidden="true"
            className="pointer-events-none absolute"
            style={{ position: "fixed", top: -9999, left: -9999 }}
        >
            <defs>
                <filter
                    id={id}
                    x="-10%"
                    y="-10%"
                    width="120%"
                    height="120%"
                    colorInterpolationFilters="sRGB"
                >
                    <feImage
                        href={mapUrl}
                        x="0%"
                        y="0%"
                        width="100%"
                        height="100%"
                        result="lensMap"
                        preserveAspectRatio="none"
                    />
                    <feDisplacementMap
                        in="SourceGraphic"
                        in2="lensMap"
                        scale={scaleR}
                        xChannelSelector="R"
                        yChannelSelector="G"
                        result="dispR"
                    />
                    <feColorMatrix
                        in="dispR"
                        type="matrix"
                        values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                        result="red"
                    />
                    <feDisplacementMap
                        in="SourceGraphic"
                        in2="lensMap"
                        scale={scaleG}
                        xChannelSelector="R"
                        yChannelSelector="G"
                        result="dispG"
                    />
                    <feColorMatrix
                        in="dispG"
                        type="matrix"
                        values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                        result="green"
                    />
                    <feDisplacementMap
                        in="SourceGraphic"
                        in2="lensMap"
                        scale={scaleB}
                        xChannelSelector="R"
                        yChannelSelector="G"
                        result="dispB"
                    />
                    <feColorMatrix
                        in="dispB"
                        type="matrix"
                        values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                        result="blue"
                    />
                    <feBlend in="red" in2="green" mode="screen" result="rg" />
                    <feBlend in="rg" in2="blue" mode="screen" />
                </filter>
            </defs>
        </svg>
    );
}
