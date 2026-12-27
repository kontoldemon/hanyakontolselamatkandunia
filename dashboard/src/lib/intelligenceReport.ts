export interface IntelligenceReportMeta {
  generatedAt: string;
  reportVersion: string;
  sensorHostname: string;
  windowHours: number;
  dataSource: string;
}

export interface IntelligenceExecutiveSummary {
  totalEvents: number;
  uniqueIps: number;
  uniqueCountries: number;
  totalSessions: number;
  activeSessions: number;
  totalConnections: number;
  totalAuthFailures: number;
  totalAuthSuccesses: number;
  totalCommands: number;
  uniqueCommands: number;
  totalBlocks: number;
  blockedIpsCurrent: number;
  avgRisk: number;
  blockRate: number;
  mttbMs: number;
  firstEventAt: string;
  lastEventAt: string;
  protocolBreakdown: {
    ssh: number;
    http: number;
    dns: number;
    containment: number;
  };
}

export interface AttackerDossier {
  ip: string;
  countryCode: string;
  countryName: string;
  city: string;
  timezone: string;
  totalEvents: number;
  sessionCount: number;
  failedLogins: number;
  successfulLogins: number;
  commandCount: number;
  firstSeen: string;
  lastSeen: string;
  maxRisk: number;
  avgRisk: number;
  lastContainmentAction: string;
  maxMttbMs: number;
  blocked: boolean;
  hasshHashes: string[];
  clientVersions: string[];
  mitreTechniques: string[];
  topUsernames: string[];
  sampleCommands: string[];
}

export interface IntelligenceReportPayload {
  ok: boolean;
  error?: string;
  meta?: IntelligenceReportMeta;
  executiveSummary?: IntelligenceExecutiveSummary;
  backendDiagnostics?: {
    sensor: Record<string, unknown>;
    clickhouse: Record<string, unknown>;
    redis: Record<string, unknown>;
    stream: Record<string, unknown>;
    anomalyEngine: Record<string, unknown>;
    containmentEngine: Record<string, unknown>;
    llmEngine: Record<string, unknown>;
    decoys: {
      count: number;
      items: Array<Record<string, unknown>>;
    };
    runtimeMetrics: Record<string, unknown>;
  };
  attackerDossiers?: AttackerDossier[];
  threatIntelligence?: {
    countries: Array<{
      countryCode: string;
      countryName: string;
      events: number;
      uniqueIps: number;
      maxRisk: number;
      blocks: number;
    }>;
    mitreMatrix: Array<{
      techniqueId: string;
      events: number;
      uniqueIps: number;
    }>;
    topCommands: Array<{
      command: string;
      count: number;
      uniqueIps: number;
      maxRisk: number;
    }>;
    topCredentials: Array<{
      username: string;
      password: string;
      count: number;
    }>;
    hasshFingerprints: Array<{
      hash: string;
      clientVersion: string;
      events: number;
      uniqueIps: number;
      knownProfile: string;
    }>;
    riskDistribution: {
      low: number;
      medium: number;
      high: number;
      critical: number;
    };
    dailyActivity: Array<{
      day: string;
      events: number;
      uniqueIps: number;
      commands: number;
      blocks: number;
    }>;
    containmentActionsBreakdown: Array<{
      action: string;
      count: number;
    }>;
  };
  recentHighRiskEvents?: Array<{
    timestamp: string;
    srcIp: string;
    countryCode: string;
    eventid: string;
    riskScore: number;
    containmentAction: string;
    mttbMs: number;
    mitreTechniques: string[];
    input: string;
  }>;
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtNum(value: unknown): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("en-US");
}

function fmtUptime(seconds: unknown): string {
  const s = Math.max(0, Math.floor(Number(seconds ?? 0)));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

function riskBadge(score: number): string {
  if (score >= 70) return `<span class="badge badge-crit">${score}</span>`;
  if (score >= 60) return `<span class="badge badge-high">${score}</span>`;
  if (score >= 30) return `<span class="badge badge-med">${score}</span>`;
  return `<span class="badge badge-low">${score}</span>`;
}

function boolBadge(val: unknown, trueLabel = "Enabled", falseLabel = "Disabled"): string {
  return val
    ? `<span class="badge badge-ok">${esc(trueLabel)}</span>`
    : `<span class="badge badge-muted">${esc(falseLabel)}</span>`;
}

export async function fetchDetailedIntelligenceReport(): Promise<IntelligenceReportPayload> {
  const response = await fetch("/api/cloudsentinel/intelligence-report", {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch intelligence report (${response.status})`);
  }
  const payload = (await response.json()) as IntelligenceReportPayload;
  if (!payload || payload.ok === false) {
    throw new Error(payload?.error || "Sensor returned an error for intelligence report");
  }
  return payload;
}

export function buildIntelligenceReportHtml(
  report: IntelligenceReportPayload,
  timelineLabel: string,
): string {
  const meta = report.meta;
  const exec = report.executiveSummary;
  const diag = report.backendDiagnostics;
  const dossiers = report.attackerDossiers ?? [];
  const intel = report.threatIntelligence;
  const forensic = report.recentHighRiskEvents ?? [];

  const sensor = diag?.sensor ?? {};
  const ch = diag?.clickhouse ?? {};
  const redis = diag?.redis ?? {};
  const stream = diag?.stream ?? {};
  const anomaly = diag?.anomalyEngine ?? {};
  const containment = diag?.containmentEngine ?? {};
  const llm = diag?.llmEngine ?? {};
  const decoys = diag?.decoys ?? { count: 0, items: [] };

  const totalRiskBucket =
    (intel?.riskDistribution?.low ?? 0) +
    (intel?.riskDistribution?.medium ?? 0) +
    (intel?.riskDistribution?.high ?? 0) +
    (intel?.riskDistribution?.critical ?? 0);

  const pct = (part: number, total: number) =>
    total > 0 ? `${((part / total) * 100).toFixed(1)}%` : "0.0%";

  const dossierRows = dossiers
    .map(
      (d) => `
      <tr>
        <td class="mono fw">${esc(d.ip)}</td>
        <td>${esc(d.countryName)} (${esc(d.countryCode)})${d.city ? `<div class="sub">${esc(d.city)}</div>` : ""}</td>
        <td class="num">${fmtNum(d.totalEvents)}<div class="sub">${fmtNum(d.sessionCount)} sess</div></td>
        <td class="num">${fmtNum(d.failedLogins)} / ${fmtNum(d.successfulLogins)}<div class="sub">${fmtNum(d.commandCount)} cmds</div></td>
        <td class="num">${riskBadge(d.maxRisk)}<div class="sub">avg ${d.avgRisk}</div></td>
        <td>
          <span class="badge ${d.blocked ? "badge-crit" : "badge-muted"}">${esc(d.lastContainmentAction)}</span>
          ${d.maxMttbMs > 0 ? `<div class="sub">${d.maxMttbMs} ms</div>` : ""}
        </td>
        <td class="mono small">
          ${d.mitreTechniques.length ? d.mitreTechniques.map((m) => `<span class="chip">${esc(m)}</span>`).join(" ") : '<span class="sub">None</span>'}
          ${d.hasshHashes.length ? `<div class="sub">HASSH: ${esc(d.hasshHashes[0])}</div>` : ""}
          ${d.clientVersions.length ? `<div class="sub">${esc(d.clientVersions[0])}</div>` : ""}
        </td>
        <td class="mono small">
          ${d.sampleCommands.length ? d.sampleCommands.slice(0, 4).map((c) => `<div><code>${esc(c.slice(0, 72))}</code></div>`).join("") : '<span class="sub">No shell commands</span>'}
        </td>
      </tr>`,
    )
    .join("");

  const countryRows = (intel?.countries ?? [])
    .map(
      (c) => `
      <tr>
        <td>${esc(c.countryName)} <span class="sub">(${esc(c.countryCode)})</span></td>
        <td class="num">${fmtNum(c.events)}</td>
        <td class="num">${fmtNum(c.uniqueIps)}</td>
        <td class="num">${riskBadge(c.maxRisk)}</td>
        <td class="num">${fmtNum(c.blocks)}</td>
      </tr>`,
    )
    .join("");

  const mitreRows = (intel?.mitreMatrix ?? [])
    .map(
      (m) => `
      <tr>
        <td class="mono fw">${esc(m.techniqueId)}</td>
        <td class="num">${fmtNum(m.events)}</td>
        <td class="num">${fmtNum(m.uniqueIps)}</td>
      </tr>`,
    )
    .join("");

  const cmdRows = (intel?.topCommands ?? [])
    .map(
      (c) => `
      <tr>
        <td class="mono small"><code>${esc(c.command.slice(0, 110))}</code></td>
        <td class="num">${fmtNum(c.count)}</td>
        <td class="num">${fmtNum(c.uniqueIps)}</td>
        <td class="num">${riskBadge(c.maxRisk)}</td>
      </tr>`,
    )
    .join("");

  const credRows = (intel?.topCredentials ?? [])
    .map(
      (c) => `
      <tr>
        <td class="mono">${esc(c.username)}</td>
        <td class="mono">${esc(c.password || "(empty)")}</td>
        <td class="num">${fmtNum(c.count)}</td>
      </tr>`,
    )
    .join("");

  const hasshRows = (intel?.hasshFingerprints ?? [])
    .map(
      (h) => `
      <tr>
        <td class="mono small">${esc(h.hash)}</td>
        <td class="mono small">${esc(h.clientVersion)}</td>
        <td>${esc(h.knownProfile || "Unclassified")}</td>
        <td class="num">${fmtNum(h.events)}</td>
        <td class="num">${fmtNum(h.uniqueIps)}</td>
      </tr>`,
    )
    .join("");

  const dailyRows = (intel?.dailyActivity ?? [])
    .map(
      (d) => `
      <tr>
        <td class="mono">${esc(d.day)}</td>
        <td class="num">${fmtNum(d.events)}</td>
        <td class="num">${fmtNum(d.uniqueIps)}</td>
        <td class="num">${fmtNum(d.commands)}</td>
        <td class="num">${fmtNum(d.blocks)}</td>
      </tr>`,
    )
    .join("");

  const containmentRows = (intel?.containmentActionsBreakdown ?? [])
    .map(
      (s) => `
      <tr>
        <td class="mono">${esc(s.action)}</td>
        <td class="num">${fmtNum(s.count)}</td>
      </tr>`,
    )
    .join("");

  const decoyRows = (decoys.items ?? [])
    .map(
      (item) => `
      <tr>
        <td class="mono small">${esc(item.path)}</td>
        <td>${esc(item.category ?? item.type ?? "decoy")}</td>
        <td>${item.canary ? '<span class="badge badge-crit">Canary</span>' : '<span class="badge badge-muted">Decoy</span>'}</td>
      </tr>`,
    )
    .join("");

  const forensicRows = forensic
    .map(
      (e) => `
      <tr>
        <td class="mono small">${esc(e.timestamp.replace("T", " ").slice(0, 19))}</td>
        <td class="mono small">${esc(e.srcIp)} <span class="sub">(${esc(e.countryCode)})</span></td>
        <td class="mono small">${esc(e.eventid)}</td>
        <td class="num">${riskBadge(e.riskScore)}</td>
        <td class="mono small">${esc(e.containmentAction)}</td>
        <td class="mono small"><code>${esc(e.input || (e.mitreTechniques.join(", ") || "-"))}</code></td>
      </tr>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>CloudSentinel SOC Intelligence &amp; Backend Diagnostics Report</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #0f172a;
    background: #f8fafc;
    margin: 0;
    padding: 0;
    font-size: 11px;
    line-height: 1.45;
  }
  .toolbar {
    position: sticky;
    top: 0;
    z-index: 100;
    background: #0f172a;
    color: #f8fafc;
    padding: 10px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid #1e293b;
  }
  .toolbar button {
    background: #2563eb;
    color: #fff;
    border: none;
    border-radius: 6px;
    padding: 7px 14px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .toolbar button:hover { background: #1d4ed8; }
  .page {
    max-width: 1280px;
    margin: 18px auto;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 24px 28px;
    box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06);
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #0f172a;
    padding-bottom: 14px;
    margin-bottom: 18px;
  }
  .header h1 {
    margin: 0 0 4px 0;
    font-size: 20px;
    letter-spacing: -0.02em;
    color: #0f172a;
  }
  .header .subtitle {
    color: #475569;
    font-size: 12px;
  }
  .meta-box {
    text-align: right;
    font-size: 10.5px;
    color: #475569;
  }
  .meta-box div { margin-bottom: 2px; }
  .section {
    margin-top: 20px;
    page-break-inside: avoid;
  }
  .section.allow-break { page-break-inside: auto; }
  h2 {
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #0f172a;
    border-left: 4px solid #2563eb;
    padding-left: 8px;
    margin: 0 0 10px 0;
  }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin-bottom: 12px;
  }
  .kpi {
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 10px 12px;
    background: #f8fafc;
  }
  .kpi .label {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #64748b;
  }
  .kpi .val {
    font-size: 18px;
    font-weight: 700;
    color: #0f172a;
    margin-top: 2px;
  }
  .kpi .hint {
    font-size: 10px;
    color: #64748b;
    margin-top: 2px;
  }
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
  }
  .grid-3 {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 12px;
  }
  .card {
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 12px;
    background: #ffffff;
  }
  .card h3 {
    margin: 0 0 8px 0;
    font-size: 11.5px;
    color: #1e293b;
    border-bottom: 1px solid #f1f5f9;
    padding-bottom: 5px;
  }
  .kv {
    display: flex;
    justify-content: space-between;
    padding: 3px 0;
    border-bottom: 1px dashed #f1f5f9;
    gap: 8px;
  }
  .kv:last-child { border-bottom: none; }
  .kv .k { color: #64748b; }
  .kv .v { font-weight: 600; color: #0f172a; text-align: right; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10.5px;
  }
  th {
    background: #f1f5f9;
    color: #334155;
    text-align: left;
    padding: 6px 8px;
    font-weight: 600;
    border-bottom: 1px solid #cbd5e1;
  }
  td {
    padding: 6px 8px;
    border-bottom: 1px solid #e2e8f0;
    vertical-align: top;
  }
  tr:nth-child(even) td { background: #fafafa; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .mono { font-family: "Cascadia Code", "JetBrains Mono", Consolas, monospace; }
  .small { font-size: 9.5px; }
  .fw { font-weight: 600; }
  .sub { font-size: 9.5px; color: #64748b; font-weight: 400; }
  code {
    background: #f1f5f9;
    padding: 1px 4px;
    border-radius: 3px;
    word-break: break-all;
  }
  .badge {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 9.5px;
    font-weight: 600;
  }
  .badge-crit { background: #fee2e2; color: #b91c1c; }
  .badge-high { background: #ffedd5; color: #c2410c; }
  .badge-med { background: #fef3c7; color: #a16207; }
  .badge-low { background: #e0f2fe; color: #0369a1; }
  .badge-ok { background: #dcfce7; color: #15803d; }
  .badge-muted { background: #f1f5f9; color: #475569; }
  .chip {
    display: inline-block;
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #bfdbfe;
    border-radius: 3px;
    padding: 0 4px;
    font-size: 9px;
    margin: 1px 2px 1px 0;
  }
  .footer {
    margin-top: 22px;
    padding-top: 10px;
    border-top: 1px solid #e2e8f0;
    font-size: 10px;
    color: #64748b;
    display: flex;
    justify-content: space-between;
  }
  @media print {
    body { background: #ffffff; }
    .toolbar { display: none; }
    .page {
      margin: 0;
      padding: 0;
      border: none;
      box-shadow: none;
      max-width: 100%;
    }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <div><strong>CloudSentinel SOC Intelligence Report</strong> &middot; Print-Ready Export</div>
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="page">
    <div class="header">
      <div>
        <h1>CloudSentinel SOC Intelligence &amp; Sensor Diagnostics Report</h1>
        <div class="subtitle">
          Authoritative ClickHouse Telemetry, Attacker Dossiers, MITRE ATT&amp;CK Mapping, and Backend Infrastructure State
        </div>
      </div>
      <div class="meta-box">
        <div><strong>Generated (UTC):</strong> ${esc(meta?.generatedAt ?? new Date().toISOString())}</div>
        <div><strong>Sensor Hostname:</strong> <span class="mono">${esc(meta?.sensorHostname ?? "unknown")}</span></div>
        <div><strong>Data Source:</strong> ${esc(meta?.dataSource ?? "clickhouse+runtime")} &middot; View: ${esc(timelineLabel)}</div>
        <div><strong>Telemetry Span:</strong> ${esc(exec?.firstEventAt ? exec.firstEventAt.slice(0, 19).replace("T", " ") : "N/A")} &rarr; ${esc(exec?.lastEventAt ? exec.lastEventAt.slice(0, 19).replace("T", " ") : "N/A")}</div>
      </div>
    </div>

    <div class="section">
      <h2>1. Executive Telemetry Summary</h2>
      <div class="kpi-grid">
        <div class="kpi">
          <div class="label">Total Events</div>
          <div class="val">${fmtNum(exec?.totalEvents)}</div>
          <div class="hint">SSH ${fmtNum(exec?.protocolBreakdown?.ssh)} &middot; HTTP ${fmtNum(exec?.protocolBreakdown?.http)} &middot; DNS ${fmtNum(exec?.protocolBreakdown?.dns)}</div>
        </div>
        <div class="kpi">
          <div class="label">Unique Source IPs</div>
          <div class="val">${fmtNum(exec?.uniqueIps)}</div>
          <div class="hint">${fmtNum(exec?.uniqueCountries)} source countries</div>
        </div>
        <div class="kpi">
          <div class="label">Captured Sessions</div>
          <div class="val">${fmtNum(exec?.totalSessions)}</div>
          <div class="hint">${fmtNum(exec?.totalConnections)} connects &middot; ${fmtNum(exec?.activeSessions)} active</div>
        </div>
        <div class="kpi">
          <div class="label">Commands &amp; Auth</div>
          <div class="val">${fmtNum(exec?.totalCommands)}</div>
          <div class="hint">${fmtNum(exec?.uniqueCommands)} unique cmds &middot; ${fmtNum(exec?.totalAuthFailures)} fail / ${fmtNum(exec?.totalAuthSuccesses)} ok</div>
        </div>
        <div class="kpi">
          <div class="label">Automated Block Actions</div>
          <div class="val">${fmtNum(exec?.totalBlocks)}</div>
          <div class="hint">${fmtNum(exec?.blockedIpsCurrent)} unique blocked IPs</div>
        </div>
        <div class="kpi">
          <div class="label">Sensor-Side Mean MTTB</div>
          <div class="val">${Number(exec?.mttbMs ?? 0).toFixed(2)} ms</div>
          <div class="hint">Detection &rarr; Event Grid / Host Block</div>
        </div>
        <div class="kpi">
          <div class="label">Average Risk Score</div>
          <div class="val">${Number(exec?.avgRisk ?? 0).toFixed(1)} / 100</div>
          <div class="hint">Evidence-based MITRE + behavior model</div>
        </div>
        <div class="kpi">
          <div class="label">Session Block Rate</div>
          <div class="val">${Number(exec?.blockRate ?? 0).toFixed(2)}%</div>
          <div class="hint">Critical events (&ge;70): ${fmtNum(intel?.riskDistribution?.critical)} (${pct(intel?.riskDistribution?.critical ?? 0, totalRiskBucket)})</div>
        </div>
      </div>

      <div class="card">
        <h3>Risk Score Distribution Across Authoritative Events</h3>
        <div class="grid-4" style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">
          <div><strong>Low (0-29):</strong> ${fmtNum(intel?.riskDistribution?.low)} <span class="sub">(${pct(intel?.riskDistribution?.low ?? 0, totalRiskBucket)})</span></div>
          <div><strong>Medium (30-59):</strong> ${fmtNum(intel?.riskDistribution?.medium)} <span class="sub">(${pct(intel?.riskDistribution?.medium ?? 0, totalRiskBucket)})</span></div>
          <div><strong>High (60-69):</strong> ${fmtNum(intel?.riskDistribution?.high)} <span class="sub">(${pct(intel?.riskDistribution?.high ?? 0, totalRiskBucket)})</span></div>
          <div><strong>Critical (70-100):</strong> ${fmtNum(intel?.riskDistribution?.critical)} <span class="sub">(${pct(intel?.riskDistribution?.critical ?? 0, totalRiskBucket)})</span></div>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>2. Backend &amp; Infrastructure Diagnostics</h2>
      <div class="grid-3">
        <div class="card">
          <h3>Honeypot Sensor &amp; Exposure</h3>
          <div class="kv"><span class="k">Hostname</span><span class="v mono">${esc(sensor.hostname)}</span></div>
          <div class="kv"><span class="k">Emulated OS</span><span class="v">${esc(sensor.osVersion)}</span></div>
          <div class="kv"><span class="k">SSH Banner</span><span class="v mono small">${esc(sensor.serverVersion)}</span></div>
          <div class="kv"><span class="k">Sensor Uptime</span><span class="v">${fmtUptime(sensor.uptimeSeconds)}</span></div>
          <div class="kv"><span class="k">SSH / HTTP / DNS Ports</span><span class="v mono">${esc(sensor.sshPort)} / ${sensor.httpEnabled ? esc(sensor.httpPort) : "off"} / ${sensor.dnsEnabled ? esc(sensor.dnsPort) : "off"}</span></div>
          <div class="kv"><span class="k">Rate Limit</span><span class="v">${esc(sensor.maxConnectionsPerIp)}/IP per ${esc(sensor.connectionWindowSeconds)}s (max ${esc(sensor.maxConnectionsTotal)})</span></div>
          <div class="kv"><span class="k">Deception Level / Mode</span><span class="v">${esc(sensor.deceptionLevel)} / ${esc(sensor.deceptionMode)}</span></div>
          <div class="kv"><span class="k">Canary Keys / HASSH</span><span class="v">${boolBadge(sensor.seedCanaryKeys, "Active", "Off")} &middot; ${esc(sensor.hasshAction)} (&ge;${esc(sensor.hasshThreshold)})</span></div>
        </div>

        <div class="card">
          <h3>ClickHouse &amp; Redis Data Plane</h3>
          <div class="kv"><span class="k">ClickHouse Health</span><span class="v">${boolBadge(ch.healthy, "Healthy", "Unavailable")}</span></div>
          <div class="kv"><span class="k">ClickHouse Target</span><span class="v mono">${esc(ch.host)}:${esc(ch.port)}</span></div>
          <div class="kv"><span class="k">Database / Table</span><span class="v mono">${esc(ch.database)}.${esc(ch.table)}</span></div>
          <div class="kv"><span class="k">Stored Rows / Size</span><span class="v">${fmtNum(ch.totalStoredRows)} rows (${esc(ch.tableSizeMb)} MB)</span></div>
          <div class="kv"><span class="k">Batch / Flush</span><span class="v">${esc(ch.batchSize)} rows / ${esc(ch.flushIntervalSeconds)}s</span></div>
          <div class="kv"><span class="k">Redis Streams</span><span class="v">${boolBadge(redis.connected, "Connected", "Disconnected")}</span></div>
          <div class="kv"><span class="k">Stream / Pending Queue</span><span class="v mono small">${esc(redis.stream)} (${fmtNum(redis.pendingEvents)})</span></div>
          <div class="kv"><span class="k">Socket.IO Live Stream</span><span class="v">${boolBadge(stream.enabled, `Port ${stream.port}`, "Disabled")}</span></div>
        </div>

        <div class="card">
          <h3>Containment, ML Anomaly &amp; LLM Engine</h3>
          <div class="kv"><span class="k">Containment Profile / Trigger</span><span class="v">${esc(containment.activeProfile)} / ${esc(containment.trigger)}</span></div>
          <div class="kv"><span class="k">Risk Threshold / TTL</span><span class="v">&ge;${esc(containment.riskThreshold)} / ${esc(containment.blockTtlSeconds)}s</span></div>
          <div class="kv"><span class="k">Event Grid / Dry-Run</span><span class="v">${boolBadge(containment.eventGridConfigured, "Configured", "Local")} &middot; ${containment.firewallDryRun ? "Dry-Run" : "Live"}</span></div>
          <div class="kv"><span class="k">Active Redis Block Keys</span><span class="v">${fmtNum(containment.activeBlockedIpsCount)} (Allowlist: ${fmtNum(containment.allowlistCount)})</span></div>
          <div class="kv"><span class="k">IsolationForest ML</span><span class="v">${boolBadge(anomaly.model_ready, "Model Ready", "Warming Up")}</span></div>
          <div class="kv"><span class="k">ML Commands / Anomalies</span><span class="v">${fmtNum(anomaly.total_commands_analyzed)} / ${fmtNum(anomaly.anomalies_detected)}</span></div>
          <div class="kv"><span class="k">LLM Provider / Model</span><span class="v mono small">${esc(llm.provider)} &rarr; ${esc(llm.model)}</span></div>
          <div class="kv"><span class="k">LLM Budget / Key</span><span class="v">${esc(llm.sessionCallLimit)}/sess, ${esc(llm.globalHourlyLimit)}/hr &middot; ${boolBadge(llm.apiKeyConfigured, "Key Set", "No Key")}</span></div>
        </div>
      </div>

      ${
        decoyRows
          ? `<div class="card" style="margin-top:12px;">
        <h3>Active Decoy &amp; Honeytoken Inventory (${decoys.count} items)</h3>
        <table>
          <thead><tr><th>Virtual Path</th><th>Category</th><th>Classification</th></tr></thead>
          <tbody>${decoyRows}</tbody>
        </table>
      </div>`
          : ""
      }
    </div>

    <div class="section allow-break">
      <h2>3. Top Attacker Dossiers (Top ${dossiers.length} Source IPs by Risk &amp; Volume)</h2>
      <table>
        <thead>
          <tr>
            <th>Source IP</th>
            <th>Geo Attribution</th>
            <th class="num">Events / Sess</th>
            <th class="num">Auth (F/S) / Cmds</th>
            <th class="num">Risk</th>
            <th>Containment Status</th>
            <th>MITRE / HASSH / Client</th>
            <th>Sample Commands</th>
          </tr>
        </thead>
        <tbody>${dossierRows || '<tr><td colspan="8" class="sub">No attacker dossiers recorded in window.</td></tr>'}</tbody>
      </table>
    </div>

    <div class="section allow-break">
      <h2>4. MITRE ATT&amp;CK Matrix &amp; Geographic Attribution</h2>
      <div class="grid-2">
        <div class="card">
          <h3>Observed MITRE ATT&amp;CK Techniques</h3>
          <table>
            <thead><tr><th>Technique ID</th><th class="num">Events</th><th class="num">Unique IPs</th></tr></thead>
            <tbody>${mitreRows || '<tr><td colspan="3" class="sub">No MITRE techniques matched.</td></tr>'}</tbody>
          </table>
        </div>
        <div class="card">
          <h3>Top Source Countries</h3>
          <table>
            <thead><tr><th>Country</th><th class="num">Events</th><th class="num">Unique IPs</th><th class="num">Max Risk</th><th class="num">Blocks</th></tr></thead>
            <tbody>${countryRows || '<tr><td colspan="5" class="sub">No country telemetry recorded.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="section allow-break">
      <h2>5. Command, Credential &amp; HASSH Fingerprint Intelligence</h2>
      <div class="grid-2">
        <div class="card">
          <h3>Top Attacker Shell Commands</h3>
          <table>
            <thead><tr><th>Command</th><th class="num">Count</th><th class="num">IPs</th><th class="num">Max Risk</th></tr></thead>
            <tbody>${cmdRows || '<tr><td colspan="4" class="sub">No shell commands recorded.</td></tr>'}</tbody>
          </table>
        </div>
        <div class="card">
          <h3>Top Brute-Force Credentials</h3>
          <table>
            <thead><tr><th>Username</th><th>Password</th><th class="num">Attempts</th></tr></thead>
            <tbody>${credRows || '<tr><td colspan="3" class="sub">No credential probes recorded.</td></tr>'}</tbody>
          </table>
        </div>
      </div>

      <div class="card" style="margin-top:12px;">
        <h3>Verified SSH HASSH Fingerprints (Synthetic Hashes Filtered)</h3>
        <table>
          <thead><tr><th>HASSH MD5</th><th>SSH Client Banner</th><th>Known Profile</th><th class="num">Events</th><th class="num">Unique IPs</th></tr></thead>
          <tbody>${hasshRows || '<tr><td colspan="5" class="sub">No real KEXINIT HASSH fingerprints captured yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    <div class="section allow-break">
      <h2>6. Daily Activity Timeline &amp; Automated Response Breakdown</h2>
      <div class="grid-2">
        <div class="card">
          <h3>Daily Sensor Activity (Last 14 Active Days)</h3>
          <table>
            <thead><tr><th>Date (UTC)</th><th class="num">Events</th><th class="num">Unique IPs</th><th class="num">Commands</th><th class="num">Blocks</th></tr></thead>
            <tbody>${dailyRows || '<tr><td colspan="5" class="sub">No daily telemetry available.</td></tr>'}</tbody>
          </table>
        </div>
        <div class="card">
          <h3>Automated Response Distribution</h3>
          <table>
            <thead><tr><th>Response Action</th><th class="num">Events</th></tr></thead>
            <tbody>${containmentRows || '<tr><td colspan="2" class="sub">No automated response actions recorded.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="section allow-break">
      <h2>7. Recent High-Risk &amp; Forensic Event Log (Latest ${forensic.length})</h2>
      <table>
        <thead>
          <tr>
            <th>Timestamp (UTC)</th>
            <th>Source IP</th>
            <th>Event ID</th>
            <th class="num">Risk</th>
            <th>Response Action</th>
            <th>Command / MITRE Evidence</th>
          </tr>
        </thead>
        <tbody>${forensicRows || '<tr><td colspan="6" class="sub">No high-risk events recorded.</td></tr>'}</tbody>
      </table>
    </div>

    <div class="footer">
      <div>CloudSentinel Threat Intelligence &amp; Visualization Platform &middot; Report Schema v${esc(meta?.reportVersion ?? "2.0")}</div>
      <div>Note: MTTB reflects sensor-side detection to Event Grid / host-block publication latency.</div>
    </div>
  </div>
</body>
</html>`;
}

export function openPrintableIntelligenceReport(
  report: IntelligenceReportPayload,
  timelineLabel: string,
): void {
  const html = buildIntelligenceReportHtml(report, timelineLabel);
  const popup = window.open("", "_blank");
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    return;
  }
  // Fallback: download as standalone HTML report if popups are blocked
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cloudsentinel-soc-report-${new Date().toISOString().replace(/[:.]/g, "-")}.html`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function downloadDetailedIntelligenceJson(
  report: IntelligenceReportPayload | null,
  fallbackContext: Record<string, unknown>,
): void {
  const payload = report
    ? {
        ...report,
        dashboardViewContext: fallbackContext,
      }
    : fallbackContext;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cloudsentinel-intel-detailed-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
