"use client";

import { useEffect } from "react";

export default function ConsoleBanner() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as { __cloudsentinel_console_logged?: boolean };
    if (win.__cloudsentinel_console_logged) return;
    win.__cloudsentinel_console_logged = true;

    const badgeMain = [
      "background: #2563eb;",
      "color: #ffffff;",
      "font-weight: 800;",
      "font-size: 11px;",
      "padding: 3px 8px;",
      "border-radius: 4px 0 0 4px;",
      "font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;",
    ].join(" ");

    const badgeSub = [
      "background: #090d16;",
      "color: #38bdf8;",
      "font-weight: 600;",
      "font-size: 11px;",
      "padding: 3px 8px;",
      "border: 1px solid rgba(56, 189, 248, 0.3);",
      "border-left: none;",
      "border-radius: 0;",
      "font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;",
    ].join(" ");

    const badgeVer = [
      "background: #111827;",
      "color: #94a3b8;",
      "font-weight: 600;",
      "font-size: 11px;",
      "padding: 3px 8px;",
      "border: 1px solid rgba(148, 163, 184, 0.25);",
      "border-left: none;",
      "border-radius: 0 4px 4px 0;",
      "font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;",
    ].join(" ");

    const gitSha = process.env.NEXT_PUBLIC_GIT_SHA || "dev";

    console.log(
      `%cCLOUDSENTINEL%cACTIVE TELEMETRY & THREAT CONTAINMENT%cgit:${gitSha}`,
      badgeMain,
      badgeSub,
      badgeVer
    );
  }, []);

  return null;
}
