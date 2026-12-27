"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MitreTechniqueInfo {
    id: string;
    name: string;
    tactic: string;
    severity: "Critical" | "High" | "Medium" | "Low";
    summary: string;
    example: string;
}

export const MITRE_CATALOG: Record<string, MitreTechniqueInfo> = {
    "T1003": {
        id: "T1003",
        name: "OS Credential Dumping",
        tactic: "Credential Access",
        severity: "Critical",
        summary: "Attacker tries to read stored password hashes or credentials from system files like /etc/shadow.",
        example: "cat /etc/shadow, dumping SAM/LSASS",
    },
    "T1016": {
        id: "T1016",
        name: "System Network Config Discovery",
        tactic: "Discovery",
        severity: "Low",
        summary: "Attacker inspects IP addresses, network interfaces, routing tables, or DNS settings.",
        example: "ip addr, ifconfig, netstat -rn",
    },
    "T1021.004": {
        id: "T1021.004",
        name: "Remote Services: SSH",
        tactic: "Lateral Movement",
        severity: "Medium",
        summary: "Attacker uses SSH to connect remotely into a host or pivot to another machine.",
        example: "Interactive SSH login session",
    },
    "T1033": {
        id: "T1033",
        name: "System Owner/User Discovery",
        tactic: "Discovery",
        severity: "Low",
        summary: "Attacker checks which user account they landed in and who owns the server.",
        example: "whoami, id, who",
    },
    "T1046": {
        id: "T1046",
        name: "Network Service Discovery",
        tactic: "Discovery",
        severity: "Medium",
        summary: "Attacker scans open ports and listening services to find exposed targets.",
        example: "nmap, masscan, TCP port probe",
    },
    "T1049": {
        id: "T1049",
        name: "System Network Connections Discovery",
        tactic: "Discovery",
        severity: "Low",
        summary: "Attacker lists active network connections to see what the host communicates with.",
        example: "ss -tulnp, netstat -antp",
    },
    "T1053": {
        id: "T1053",
        name: "Scheduled Task/Job",
        tactic: "Persistence",
        severity: "High",
        summary: "Attacker schedules a recurring command so their payload keeps running automatically.",
        example: "crontab -l, /etc/cron.d/",
    },
    "T1053.003": {
        id: "T1053.003",
        name: "Scheduled Task: Cron",
        tactic: "Persistence",
        severity: "High",
        summary: "Attacker abuses Linux cron jobs to maintain persistence or re-download malware.",
        example: "crontab -e, echo '* * * * * ...' > /etc/cron.d",
    },
    "T1057": {
        id: "T1057",
        name: "Process Discovery",
        tactic: "Discovery",
        severity: "Low",
        summary: "Attacker lists running processes to spot security tools, competing miners, or databases.",
        example: "ps aux, top, pgrep",
    },
    "T1059": {
        id: "T1059",
        name: "Command & Scripting Interpreter",
        tactic: "Execution",
        severity: "Medium",
        summary: "Attacker runs shell commands or scripts directly on the compromised host.",
        example: "sh -c '...', python -c '...'",
    },
    "T1059.001": {
        id: "T1059.001",
        name: "PowerShell",
        tactic: "Execution",
        severity: "High",
        summary: "Attacker executes PowerShell scripts to automate actions or download payloads.",
        example: "powershell -enc ...",
    },
    "T1059.003": {
        id: "T1059.003",
        name: "Windows Command Shell",
        tactic: "Execution",
        severity: "Medium",
        summary: "Attacker invokes cmd.exe style commands for reconnaissance or payload execution.",
        example: "cmd.exe /c ...",
    },
    "T1059.004": {
        id: "T1059.004",
        name: "Unix Shell",
        tactic: "Execution",
        severity: "Medium",
        summary: "Attacker executes Linux shell commands or chained pipelines inside the SSH terminal.",
        example: "uname -a; id; cat /proc/cpuinfo",
    },
    "T1071": {
        id: "T1071",
        name: "Application Layer Protocol",
        tactic: "Command & Control",
        severity: "Medium",
        summary: "Attacker uses standard web or DNS traffic to communicate with a remote server.",
        example: "HTTP/HTTPS or DNS beacon query",
    },
    "T1078": {
        id: "T1078",
        name: "Valid Accounts",
        tactic: "Initial Access",
        severity: "High",
        summary: "Attacker signs in successfully using weak, default, or leaked credentials.",
        example: "SSH login as root/admin with guessed password",
    },
    "T1082": {
        id: "T1082",
        name: "System Information Discovery",
        tactic: "Discovery",
        severity: "Low",
        summary: "Attacker checks OS version, CPU architecture, and RAM before choosing a payload.",
        example: "uname -a, lscpu, free -m",
    },
    "T1083": {
        id: "T1083",
        name: "File and Directory Discovery",
        tactic: "Discovery",
        severity: "Low",
        summary: "Attacker browses folders looking for config files, backups, or secrets.",
        example: "ls -la, find / -name '*pass*'",
    },
    "T1087": {
        id: "T1087",
        name: "Account Discovery",
        tactic: "Discovery",
        severity: "Low",
        summary: "Attacker enumerates user accounts on the machine to find privileged targets.",
        example: "cat /etc/passwd, getent passwd",
    },
    "T1087.001": {
        id: "T1087.001",
        name: "Local Account Discovery",
        tactic: "Discovery",
        severity: "Low",
        summary: "Attacker reads local user definitions to check existing logins and UIDs.",
        example: "cat /etc/passwd",
    },
    "T1090": {
        id: "T1090",
        name: "Proxy",
        tactic: "Command & Control",
        severity: "Medium",
        summary: "Attacker attempts to tunnel or route traffic through the host to hide their origin.",
        example: "SOCKS proxy, SSH port forwarding",
    },
    "T1098": {
        id: "T1098",
        name: "Account Manipulation",
        tactic: "Persistence",
        severity: "Critical",
        summary: "Attacker alters accounts, passwords, or SSH keys to lock in long-term access.",
        example: "usermod, chpasswd, authorized_keys edit",
    },
    "T1098.004": {
        id: "T1098.004",
        name: "SSH Authorized Keys",
        tactic: "Persistence",
        severity: "Critical",
        summary: "Attacker injects their own public SSH key so they can return without a password.",
        example: "echo 'ssh-rsa ...' >> ~/.ssh/authorized_keys",
    },
    "T1105": {
        id: "T1105",
        name: "Ingress Tool Transfer",
        tactic: "Command & Control",
        severity: "High",
        summary: "Attacker downloads an external script or binary onto the host.",
        example: "wget http://.../bot.sh, curl -O ...",
    },
    "T1110": {
        id: "T1110",
        name: "Brute Force",
        tactic: "Credential Access",
        severity: "High",
        summary: "Attacker repeatedly guesses usernames and passwords to break into SSH.",
        example: "Automated root/password login burst",
    },
    "T1190": {
        id: "T1190",
        name: "Exploit Public-Facing App",
        tactic: "Initial Access",
        severity: "High",
        summary: "Attacker probes internet-facing web endpoints for known software or router flaws.",
        example: "GET /cgi-bin/home.tcl, /wp-login.php",
    },
    "T1204": {
        id: "T1204",
        name: "User Execution",
        tactic: "Execution",
        severity: "Medium",
        summary: "Attacker executes a downloaded file or script to trigger the next attack stage.",
        example: "sh bot.sh, ./miner",
    },
    "T1222": {
        id: "T1222",
        name: "File Permissions Modification",
        tactic: "Defense Evasion",
        severity: "Medium",
        summary: "Attacker changes file permissions, usually to make a dropped payload executable.",
        example: "chmod +x /tmp/payload, chmod 777",
    },
    "T1222.002": {
        id: "T1222.002",
        name: "Linux Permissions Modification",
        tactic: "Defense Evasion",
        severity: "Medium",
        summary: "Attacker uses chmod/chown on Linux so malware can run or evade restrictions.",
        example: "chmod +x /tmp/x && /tmp/x",
    },
    "T1486": {
        id: "T1486",
        name: "Data Encrypted for Impact",
        tactic: "Impact",
        severity: "Critical",
        summary: "Ransomware-like behavior attempting to encrypt files and disrupt availability.",
        example: "openssl enc / mass file encryption",
    },
    "T1496": {
        id: "T1496",
        name: "Resource Hijacking",
        tactic: "Impact",
        severity: "Critical",
        summary: "Attacker tries to abuse server CPU/GPU power, most often for cryptocurrency mining.",
        example: "xmrig download, stratum+tcp pool config",
    },
    "T1505.003": {
        id: "T1505.003",
        name: "Web Shell",
        tactic: "Persistence",
        severity: "Critical",
        summary: "Attacker plants a web-accessible backdoor script to run commands remotely.",
        example: "Writing PHP/JSP webshell to /var/www/html",
    },
    "T1543.002": {
        id: "T1543.002",
        name: "Systemd Service",
        tactic: "Persistence",
        severity: "High",
        summary: "Attacker registers a fake systemd service so malware restarts on every reboot.",
        example: "systemctl enable /etc/systemd/system/...",
    },
    "T1552": {
        id: "T1552",
        name: "Unsecured Credentials",
        tactic: "Credential Access",
        severity: "High",
        summary: "Attacker searches for plaintext passwords, API tokens, or keys left on disk.",
        example: "Reading .env, config.php, or backup creds",
    },
    "T1552.004": {
        id: "T1552.004",
        name: "Private Keys",
        tactic: "Credential Access",
        severity: "High",
        summary: "Attacker tries to steal SSH private keys to move laterally across servers.",
        example: "cat ~/.ssh/id_rsa",
    },
    "T1555": {
        id: "T1555",
        name: "Credentials from Password Stores",
        tactic: "Credential Access",
        severity: "High",
        summary: "Attacker inspects stored credential files, cloud configs, or keyrings.",
        example: "cat ~/.aws/credentials, ~/.mysql_history",
    },
    "T1562": {
        id: "T1562",
        name: "Impair Defenses",
        tactic: "Defense Evasion",
        severity: "High",
        summary: "Attacker attempts to disable firewalls, logging, or competing processes.",
        example: "pkill -9, ufw disable, rm -rf logs",
    },
    "T1571": {
        id: "T1571",
        name: "Non-Standard Port",
        tactic: "Command & Control",
        severity: "Medium",
        summary: "Attacker connects over an unusual port to evade simple network filtering.",
        example: "Outbound call to high/uncommon TCP port",
    },
};

export function getMitreInfo(techniqueId: string): MitreTechniqueInfo {
    const known = MITRE_CATALOG[techniqueId];
    if (known) return known;
    return {
        id: techniqueId,
        name: "Mapped ATT&CK Technique",
        tactic: "Telemetry Match",
        severity: "Medium",
        summary: "This behavior pattern was matched by CloudSentinel's real-time detection rules.",
        example: "Correlated command or network event",
    };
}

function mitreDocUrl(techniqueId: string): string {
    const path = techniqueId.replace(".", "/");
    return `https://attack.mitre.org/techniques/${path}/`;
}

const SEVERITY_STYLES: Record<MitreTechniqueInfo["severity"], string> = {
    Critical: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
    High: "bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30",
    Medium: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    Low: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
};

interface MitreHoverCardProps {
    techniqueId: string;
}

export default function MitreHoverCard({ techniqueId }: MitreHoverCardProps) {
    const info = getMitreInfo(techniqueId);
    const triggerRef = useRef<HTMLDivElement>(null);
    const closeTimerRef = useRef<number | null>(null);
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

    useEffect(() => {
        return () => {
            if (closeTimerRef.current !== null) {
                window.clearTimeout(closeTimerRef.current);
            }
        };
    }, []);

    const updatePosition = useCallback(() => {
        const el = triggerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cardWidth = 280;
        const cardHeight = 190;
        const gap = 10;

        // Prefer opening to the left (over the wide terminal replay area), else below
        let left = rect.left - cardWidth - gap;
        let top = rect.top - 12;

        if (left < 12) {
            left = Math.max(12, Math.min(window.innerWidth - cardWidth - 12, rect.left));
            top = rect.bottom + 8;
        }
        if (top + cardHeight > window.innerHeight - 12) {
            top = Math.max(12, window.innerHeight - cardHeight - 12);
        }
        setPos({ top, left });
    }, []);

    const showCard = () => {
        if (closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
        updatePosition();
        setOpen(true);
    };

    const scheduleHide = () => {
        if (closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current);
        }
        closeTimerRef.current = window.setTimeout(() => setOpen(false), 140);
    };

    return (
        <>
            <div
                ref={triggerRef}
                role="button"
                tabIndex={0}
                onMouseEnter={showCard}
                onMouseLeave={scheduleHide}
                onFocus={showCard}
                onBlur={scheduleHide}
                onClick={() => (open ? setOpen(false) : showCard())}
                className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-red-500/[0.06] border border-red-500/15 text-xs hover:bg-red-500/12 hover:border-red-500/35 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-red-400/50 transition-all cursor-pointer gap-2"
            >
                <div className="flex flex-col min-w-0">
                    <span className="text-red-600 dark:text-red-300 font-semibold tracking-tight">
                        {info.id}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-sans truncate">
                        {info.name}
                    </span>
                </div>
                <span className="text-[9.5px] font-mono text-red-500 font-bold px-1.5 py-0.5 rounded bg-red-500/10 border border-red-500/20 shrink-0">
                    HIT
                </span>
            </div>

            {typeof document !== "undefined" && open && pos
                ? createPortal(
                    <div
                        role="tooltip"
                        onMouseEnter={showCard}
                        onMouseLeave={scheduleHide}
                        style={{
                            top: pos.top,
                            left: pos.left,
                            width: 280,
                            backdropFilter: "url(#cs-liquid-glass-mitre) blur(2px) saturate(145%)",
                            WebkitBackdropFilter: "blur(3px) saturate(145%)",
                        }}
                        className="fixed z-[500] overflow-hidden rounded-2xl border border-slate-900/[0.11] dark:border-white/[0.18] bg-white/[0.38] dark:bg-black/[0.36] p-3.5 text-slate-900 dark:text-slate-100 shadow-[0_14px_34px_rgba(15,23,42,0.14),0_2px_8px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.92),inset_0_-1px_0_rgba(15,23,42,0.06),inset_1px_0_0_rgba(255,255,255,0.65)] dark:shadow-[0_16px_38px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.18),inset_0_-1px_0_rgba(255,255,255,0.04)] animate-in fade-in zoom-in-95 duration-150"
                    >
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-2xl bg-[linear-gradient(135deg,rgba(255,255,255,0.62)_0%,rgba(255,255,255,0.14)_30%,transparent_54%,rgba(56,189,248,0.07)_100%)] dark:bg-[linear-gradient(135deg,rgba(255,255,255,0.12)_0%,transparent_34%,rgba(56,189,248,0.05)_100%)]"
                        />
                        <div className="relative flex items-start justify-between gap-2 pb-2 border-b border-slate-900/10 dark:border-white/10">
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <ShieldAlert size={13} className="text-red-500 shrink-0" />
                                    <span className="font-mono text-xs font-bold tracking-tight text-red-600 dark:text-red-300">
                                        {info.id}
                                    </span>
                                </div>
                                <p className="mt-0.5 text-[12px] font-semibold leading-snug text-slate-900 dark:text-white">
                                    {info.name}
                                </p>
                            </div>
                            <span
                                className={cn(
                                    "shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] font-semibold",
                                    SEVERITY_STYLES[info.severity],
                                )}
                            >
                                {info.severity}
                            </span>
                        </div>

                        <div className="relative mt-2 space-y-2 text-[11px] leading-relaxed">
                            <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                    Tactic
                                </span>
                                <span className="rounded-md bg-white/35 dark:bg-white/10 border border-slate-900/10 dark:border-white/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-900 dark:text-slate-100">
                                    {info.tactic}
                                </span>
                            </div>

                            <p className="text-slate-900 dark:text-slate-100 font-medium">
                                {info.summary}
                            </p>

                            <div className="rounded-xl bg-white/35 dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/15 px-2.5 py-1.5">
                                <span className="block text-[9.5px] uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-0.5">
                                    Example Activity
                                </span>
                                <code className="font-mono text-[10px] text-slate-900 dark:text-slate-100 break-words">
                                    {info.example}
                                </code>
                            </div>

                            <a
                                href={mitreDocUrl(info.id)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline pt-0.5"
                            >
                                View on MITRE ATT&amp;CK
                                <ExternalLink size={10} />
                            </a>
                        </div>
                    </div>,
                    document.body,
                )
                : null}
        </>
    );
}
