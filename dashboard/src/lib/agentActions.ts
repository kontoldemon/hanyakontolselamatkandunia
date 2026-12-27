type AgentActionType =
  | "navigate_session"
  | "navigate_page"
  | "show_threat_map"
  | "block_ip"
  | "export_data"
  | "toggle_exposure"
  | "ui_command";

const VALID_ACTION_TYPES: ReadonlySet<AgentActionType> = new Set<AgentActionType>([
  "navigate_session",
  "navigate_page",
  "show_threat_map",
  "block_ip",
  "export_data",
  "toggle_exposure",
  "ui_command",
]);

export interface AgentAction {
  type: AgentActionType;
  label: string;
  description: string;
  params: Record<string, string>;
}

export interface AgentTokenUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  estimated?: boolean;
}

export interface AgentMessage {
  role: "user" | "ai";
  content: string;
  postActionContent?: string;
  actions?: AgentAction[];
  actionState?: "pending" | "approved" | "executing" | "done" | "denied";
  thinking?: string;
  model?: string;
  thinkingMs?: number;
  totalMs?: number;
  tokensPerSec?: number;
  usage?: AgentTokenUsage;
  streaming?: boolean;
  startedAt?: number;
}

export const UI_TARGETS: Record<string, { page: string; label: string }> = {
  "sessions.search":          { page: "/sessions", label: "Sessions search" },
  "sessions.filter":          { page: "/sessions", label: "Sessions filter" },
  "sessions.select":          { page: "/sessions", label: "Select session" },
  "intel.sort":               { page: "/intelligence", label: "Command sort order" },
  "intel.search":             { page: "/intelligence", label: "Command search" },
  "intel.page":               { page: "/intelligence", label: "Command page" },
  "settings.deception_level": { page: "/settings", label: "Deception level" },
  "settings.hassh_action":    { page: "/settings", label: "HASSH action" },
  "settings.hassh_threshold": { page: "/settings", label: "HASSH confidence threshold" },
  "settings.containment_trigger":    { page: "/settings", label: "Auto-response trigger condition" },
  "settings.containment_execution":  { page: "/settings", label: "Auto-response execution path" },
  "settings.fake_keys":       { page: "/settings", label: "Fake AWS keys injection" },
  "socket.fullscreen":        { page: "/telemetry", label: "Socket telemetry fullscreen" },
  "replay.fullscreen":        { page: "/sessions", label: "Replay fullscreen" },
  "replay.mode":              { page: "/sessions", label: "Replay filter mode" },
  "replay.copy":              { page: "/sessions", label: "Copy replay" },
  "sidebar.toggle":           { page: "*", label: "Sidebar collapse/expand" },
  "sidebar.theme":            { page: "*", label: "Theme mode" },
};

const MARKER_RE = /\[ACTION:(\w+):([^\]]*)\]/g;

function capitalize(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function labelForAction(type: AgentActionType, param: string): { label: string; description: string } {
  switch (type) {
    case "navigate_session":
      return { label: `View attacker ${param}`, description: "Navigate to Sessions and show full details" };
    case "block_ip":
      return { label: `Block IP ${param}`, description: "Apply an automated firewall block at the sensor" };
    case "navigate_page": {
      const names: Record<string, string> = {
        "/dashboard": "War Room",
        "/sessions": "Sessions",
        "/intelligence": "Intelligence",
        "/telemetry": "Telemetry",
        "/settings": "Settings",
      };
      return { label: `Go to ${names[param] ?? capitalize(param)}`, description: `Navigate to the ${names[param] ?? param} page` };
    }
    case "show_threat_map":
      return { label: "Show Threat Map", description: "Navigate to War Room and focus the global map" };
    case "export_data":
      return { label: "Export Sensor Data", description: "Download the full sensor JSON payload" };
    case "toggle_exposure":
      return { label: "Toggle Honeypot Exposure", description: "Pause or resume public honeypot traffic" };
    case "ui_command": {
      const eqIdx = param.indexOf("=");
      let target = param;
      let value = "toggle";
      if (eqIdx >= 0) {
        target = param.slice(0, eqIdx).trim();
        value = param.slice(eqIdx + 1).trim() || "toggle";
      } else {
        const colonIdx = param.indexOf(":");
        if (colonIdx >= 0) {
          target = param.slice(0, colonIdx).trim();
          value = param.slice(colonIdx + 1).trim() || "toggle";
        }
      }
      const meta = UI_TARGETS[target];
      const friendlyLabel = meta?.label ?? target;
      return { label: `Set ${friendlyLabel}`, description: `Change ${friendlyLabel} to "${value}"` };
    }
    default:
      return { label: String(type), description: "" };
  }
}

export function parseActionsFromResponse(aiText: string): { cleanText: string; postActionContent?: string; actions: AgentAction[] } {
  const actions: AgentAction[] = [];
  let postActionContent: string | undefined;

  const match = aiText.match(/<post_action_explanation>([\s\S]*?)<\/post_action_explanation>/i);
  let processText = aiText;
  if (match) {
    postActionContent = match[1].trim();
    processText = aiText.replace(match[0], "").trim();
  }

  const cleanText = processText.replace(MARKER_RE, (_, rawType: string, rawParam: string) => {
    const type = rawType as AgentActionType;
    if (!VALID_ACTION_TYPES.has(type)) {
      return "";
    }
    const param = (rawParam ?? "").trim();

    if (type === "ui_command") {
      const eqIndex = param.indexOf("=");
      let target = param;
      let value = "toggle";
      if (eqIndex >= 0) {
        target = param.slice(0, eqIndex).trim();
        value = param.slice(eqIndex + 1).trim() || "toggle";
      } else {
        const colonIndex = param.indexOf(":");
        if (colonIndex >= 0) {
          target = param.slice(0, colonIndex).trim();
          value = param.slice(colonIndex + 1).trim() || "toggle";
        }
      }
      const { label, description } = labelForAction(type, param);
      actions.push({ type, label, description, params: { target, value } });
    } else {
      let resolvedParam = param;
      if (type === "navigate_page" && param === "/") resolvedParam = "/dashboard";
      if (type === "navigate_page") {
        const allowed = new Set(["/dashboard", "/sessions", "/intelligence", "/telemetry", "/settings"]);
        const normalized = resolvedParam.startsWith("/") ? resolvedParam : `/${resolvedParam}`;
        resolvedParam = allowed.has(normalized) ? normalized : "/dashboard";
      }
      const { label, description } = labelForAction(type, resolvedParam);
      actions.push({ type, label, description, params: { value: resolvedParam } });
    }
    return "";
  }).replace(/\n{3,}/g, "\n\n").trim();

  const finalClean =
    actions.length === 0 && postActionContent
      ? [cleanText, postActionContent].filter(Boolean).join("\n\n")
      : cleanText;

  return {
    cleanText: finalClean,
    postActionContent: actions.length > 0 ? postActionContent : undefined,
    actions,
  };
}

export { detectIntentActions } from "./agentIntentDetector";
