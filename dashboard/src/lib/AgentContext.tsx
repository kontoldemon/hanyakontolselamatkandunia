"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useRouter, usePathname } from "next/navigation";
import type { AgentAction } from "@/lib/agentActions";
import { UI_TARGETS } from "@/lib/agentActions";

interface AgentContextValue {
  isExecuting: boolean;
  currentAction: AgentAction | null;
  executeAction: (action: AgentAction) => Promise<string>;
  cancelAction: () => void;
  registerCommand: (target: string, handler: (value: string) => void) => void;
  unregisterCommand: (target: string) => void;
}

const AgentContext = createContext<AgentContextValue>({
  isExecuting: false,
  currentAction: null,
  executeAction: async () => "",
  cancelAction: () => {},
  registerCommand: () => {},
  unregisterCommand: () => {},
});

export function useAgent() {
  return useContext(AgentContext);
}

export function useAgentCommand(target: string, handler: (value: string) => void) {
  const { registerCommand, unregisterCommand } = useAgent();
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    const stableHandler = (v: string) => handlerRef.current(v);
    registerCommand(target, stableHandler);
    return () => unregisterCommand(target);
  }, [target, registerCommand, unregisterCommand]);
}

export function AgentProvider({ children }: { children: ReactNode }) {
  const [isExecuting, setIsExecuting] = useState(false);
  const [currentAction, setCurrentAction] = useState<AgentAction | null>(null);
  const abortRef = useRef(false);
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const commandHandlers = useRef<Map<string, (value: string) => void>>(new Map());

  const registerCommand = useCallback((target: string, handler: (value: string) => void) => {
    commandHandlers.current.set(target, handler);
  }, []);

  const unregisterCommand = useCallback((target: string) => {
    commandHandlers.current.delete(target);
  }, []);

  const dispatchCommand = useCallback((target: string, value: string): boolean => {
    const handler = commandHandlers.current.get(target);
    if (handler) {
      handler(value);
      return true;
    }
    return false;
  }, []);

  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Retry dispatching a command (handlers may not be registered yet after navigation)
  const dispatchWithRetry = useCallback(
    async (target: string, value: string, retries = 5, delay = 400): Promise<boolean> => {
      for (let i = 0; i < retries; i++) {
        if (dispatchCommand(target, value)) return true;
        await wait(delay);
      }
      return false;
    },
    [dispatchCommand],
  );

  const executeAction = useCallback(
    async (action: AgentAction): Promise<string> => {
      abortRef.current = false;
      setCurrentAction(action);
      setIsExecuting(true);

      await wait(800);
      if (abortRef.current) {
        setIsExecuting(false);
        setCurrentAction(null);
        return "Action cancelled.";
      }

      let result = "";

      try {
        switch (action.type) {
          case "navigate_session": {
            const ip = action.params.value;
            if (pathnameRef.current !== "/sessions") {
              router.push(`/sessions?focusIp=${encodeURIComponent(ip)}`);
              router.refresh();
              await wait(1200);
            } else {
              await dispatchWithRetry("sessions.select", ip);
              await wait(400);
            }
            result = `Navigated to Sessions and focused on attacker ${ip}. You can now see full session details, terminal replay, automated response status, and MITRE ATT&CK mappings.`;
            break;
          }

          case "navigate_page": {
            let path = action.params.value || "/dashboard";
            if (path === "/") path = "/dashboard"; // Remap legacy LLM prompts
            if (!path.startsWith("/")) path = `/${path}`;
            const allowed = new Set(["/dashboard", "/sessions", "/intelligence", "/telemetry", "/settings"]);
            if (!allowed.has(path)) path = "/dashboard";
            router.push(path);
            await wait(1000);
            const names: Record<string, string> = { "/dashboard": "War Room", "/sessions": "Sessions", "/intelligence": "Intelligence", "/telemetry": "Telemetry", "/settings": "Settings" };
            result = `Navigated to ${names[path] ?? path}. You're now viewing the latest data.`;
            break;
          }

          case "show_threat_map": {
            router.push("/dashboard");
            // Fire focus signal twice to survive route transition timing.
            window.dispatchEvent(new Event("agent:focus-threat-map"));
            await wait(600);
            window.dispatchEvent(new Event("agent:focus-threat-map"));
            await wait(600);
            result = "Navigated to the War Room. The Global Threat Map is now visible with real-time attack indicators.";
            break;
          }

          case "block_ip": {
            const ip = action.params.value;
            try {
              const res = await fetch("/api/cloudsentinel/block-ip", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ip, ttl: 3600, reason: "agent-assisted" }),
              });
              const data = await res.json();
              result = data.ok
                ? data.action === "dry_run_block" || data.action === "detect_only"
                  ? `Block request for ${ip} was accepted, but automated response is in ${data.action === "dry_run_block" ? "dry-run" : "detect-only"} mode, so no firewall rule was enforced.`
                  : `IP ${ip} has been blocked via ${data.action ?? "the sensor firewall"}. The block will expire in 1 hour.`
                : `Block attempt for ${ip} returned: ${data.error ?? "unknown error"}.`;
            } catch {
              result = `Network error while trying to block ${ip}. Verify sensor status in Settings.`;
            }
            break;
          }

          case "export_data": {
            if (pathnameRef.current !== "/dashboard") {
              router.push("/dashboard");
              await wait(1500);
            }
            window.dispatchEvent(new Event("agent:export"));
            result = "Sensor data exported and downloading to your device now.";
            break;
          }

          case "toggle_exposure": {
            if (pathnameRef.current !== "/settings") {
              router.push("/settings");
              await wait(1200);
            }
            try {
              const stateRes = await fetch("/api/cloudsentinel/war-room-state", { cache: "no-store" });
              const state = await stateRes.json().catch(() => ({}));
              const current = state?.exposure?.effectiveEnabled;
              if (typeof current !== "boolean") {
                result = "Exposure state is unknown right now. Open Settings to review the gateway before toggling.";
                break;
              }
              const res = await fetch("/api/cloudsentinel/exposure", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ enabled: !current }),
              });
              const data = await res.json();
              result = data.ok
                ? `Honeypot exposure has been ${data.paused ? "paused" : "resumed"}. Admin dashboard remains online.`
                : `Exposure toggle failed: ${data.error ?? "unknown error"}.`;
            } catch {
              result = "Network error while toggling exposure. Verify the sensor is online.";
            }
            break;
          }

          case "ui_command": {
            let target = (action.params.target ?? "").trim();
            let value = (action.params.value ?? "toggle").trim() || "toggle";
            if (!UI_TARGETS[target] && target.includes(":")) {
              const colonIdx = target.indexOf(":");
              value = target.slice(colonIdx + 1).trim() || value;
              target = target.slice(0, colonIdx).trim();
            }

            const meta = UI_TARGETS[target];
            const targetPage = meta?.page;

            // Only navigate for known page-scoped controls; never fall back to "/" landing page
            if (targetPage && targetPage !== "*" && pathnameRef.current !== targetPage) {
              router.push(targetPage);
              await wait(1500); // wait for page mount and handler registration
            }

            const dispatched = await dispatchWithRetry(target, value);
            await wait(400);

            if (dispatched) {
              const friendlyLabel = meta?.label ?? target;
              result = `Successfully updated ${friendlyLabel}${value !== "toggle" ? ` to "${value}"` : ""}.`;
            } else {
              result = `Could not find the UI control "${target}". The component may not be mounted yet.`;
            }
            break;
          }

          default:
            result = "Unknown action type.";
        }
      } catch (err) {
        result = `Action failed: ${err instanceof Error ? err.message : "unknown error"}`;
      }

      await wait(600);
      setIsExecuting(false);
      setCurrentAction(null);
      return result;
    },
    [router, dispatchWithRetry],
  );

  const cancelAction = useCallback(() => {
    abortRef.current = true;
    setIsExecuting(false);
    setCurrentAction(null);
  }, []);

  return (
    <AgentContext.Provider
      value={{ isExecuting, currentAction, executeAction, cancelAction, registerCommand, unregisterCommand }}
    >
      {children}
    </AgentContext.Provider>
  );
}
