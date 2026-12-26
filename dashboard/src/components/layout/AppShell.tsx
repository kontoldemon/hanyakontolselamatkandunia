"use client";

import type { ReactNode } from "react";
import Sidebar from "@/components/layout/Sidebar";
import AIChatAgent from "@/components/agent/AIChatAgent";
import AgentOverlay from "@/components/agent/AgentOverlay";
import ConnectionSoundNotifier from "@/components/layout/ConnectionSoundNotifier";
import { AgentProvider } from "@/lib/AgentContext";

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <AgentProvider>
      <div className="flex h-dvh overflow-hidden flex-col bg-slate-50 text-slate-900 antialiased selection:bg-blue-500/30 transition-colors duration-300 dark:bg-[#050505] dark:text-slate-100 md:flex-row relative">
        <Sidebar />
        <main className="flex-1 min-w-0 h-full overflow-y-auto overscroll-contain bg-slate-50 p-4 pb-[calc(4.5rem_+_env(safe-area-inset-bottom))] dark:bg-[#050505] md:p-6 md:pb-6 lg:p-8 relative">
          {children}
        </main>
      </div>
      <ConnectionSoundNotifier />
      <AIChatAgent />
      <AgentOverlay />
    </AgentProvider>
  );
}
