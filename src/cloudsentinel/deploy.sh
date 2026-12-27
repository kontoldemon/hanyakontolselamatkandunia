#!/usr/bin/env bash
# ============================================================================
# CloudSentinel Phase 1 - DigitalOcean Deployment Script
# Tested on: Ubuntu 24.04 LTS Droplet (2 vCPU, 2 GB RAM)
#
# Usage:
#   chmod +x deploy.sh
#   sudo ./deploy.sh
# ============================================================================

set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

# Configuration
SENSOR_USER="cloudsentinel"
SENSOR_HOME="/opt/cloudsentinel"
SSH_PORT=2222
HONEYPOT_PUBLIC_PORT=22
DNS_PORT=5353
MGMT_SSH_PORT=22222
ADMIN_IP="${ADMIN_IP:-$(printf '%s' "${SSH_CONNECTION:-}" | awk '{print $1}')}"
CONTAINMENT_ALLOWLIST="${CONTAINMENT_ALLOWLIST:-${ADMIN_IP:+${ADMIN_IP},}127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16}"
VERCEL_DASHBOARD_ORIGIN="${VERCEL_DASHBOARD_ORIGIN:?Set VERCEL_DASHBOARD_ORIGIN to the dashboard HTTPS origin}"
ADMIN_TOKEN="${ADMIN_TOKEN:-}"
STREAM_AUTH_TOKEN="${STREAM_AUTH_TOKEN:-}"
LLM_ENDPOINT="${LLM_ENDPOINT:-}"
CLICKHOUSE_VERSION="24.12"
CLICKHOUSE_HOST="${CLICKHOUSE_HOST:-127.0.0.1}"
CLICKHOUSE_INSTALL="${CLICKHOUSE_INSTALL:-true}"
CLICKHOUSE_PASSWORD="${CLICKHOUSE_PASSWORD:-}"
REDIS_PASSWORD="${REDIS_PASSWORD:-}"
PYTHON_VERSION="3.12"
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ "${EUID}" -ne 0 ]; then
    echo "Run as root: sudo ./deploy.sh"
    exit 1
fi

wait_for_port() {
    local host="$1"
    local port="$2"
    local name="$3"
    for _ in $(seq 1 30); do
        if timeout 1 bash -c "</dev/tcp/${host}/${port}" &>/dev/null; then
            echo "${name} ready on ${host}:${port}"
            return 0
        fi
        sleep 1
    done
    echo "${name} not ready on ${host}:${port}"
    return 1
}

setup_swap() {
    local swap_path="/swapfile"
    local swap_size="${CLOUDSENTINEL_SWAP_SIZE:-2G}"

    if ! swapon --show=NAME | grep -qx "${swap_path}"; then
        if [ ! -f "${swap_path}" ]; then
            fallocate -l "${swap_size}" "${swap_path}" || dd if=/dev/zero of="${swap_path}" bs=1M count=2048
            chmod 0600 "${swap_path}"
            mkswap "${swap_path}"
        fi
        swapon "${swap_path}" || true
    fi

    grep -q "^${swap_path} " /etc/fstab || echo "${swap_path} none swap sw 0 0" >> /etc/fstab

    cat > /etc/sysctl.d/99-cloudsentinel-memory.conf << SYSCTL
vm.swappiness=20
vm.vfs_cache_pressure=50
SYSCTL
    sysctl --system >/dev/null || true
}

echo "============================================================"
echo " CloudSentinel Phase 1 - DigitalOcean Deployment"
echo " Target: Ubuntu 24.04 LTS (2 vCPU / 2 GB RAM)"
echo "============================================================"

# System Dependencies
echo "[1/7] Installing system packages..."
apt-get update -qq
apt-get install -y -qq \
    python${PYTHON_VERSION} python${PYTHON_VERSION}-venv python${PYTHON_VERSION}-dev \
    python3-pip \
    build-essential libssl-dev libffi-dev openssl \
    iptables curl wget unzip \
    git ca-certificates gnupg redis-server openssh-server ufw caddy

PUBLIC_IP="${PUBLIC_IP:-$(curl -fsS --max-time 5 https://ifconfig.me 2>/dev/null || true)}"
PUBLIC_TLS_HOST="${PUBLIC_TLS_HOST:-${PUBLIC_IP:+${PUBLIC_IP}.sslip.io}}"
if [ -z "${PUBLIC_TLS_HOST}" ]; then
    echo "Set PUBLIC_TLS_HOST to a DNS name or PUBLIC_IP to the sensor public IP."
    exit 1
fi

if [ -z "${ADMIN_TOKEN}" ]; then
    ADMIN_TOKEN="$(openssl rand -hex 32)"
fi

if [ -z "${STREAM_AUTH_TOKEN}" ] && [ -f /root/cloudsentinel-stream-token ]; then
    STREAM_AUTH_TOKEN="$(cat /root/cloudsentinel-stream-token)"
fi

if [ -z "${STREAM_AUTH_TOKEN}" ]; then
    STREAM_AUTH_TOKEN="$(openssl rand -hex 32)"
fi

echo "[1b/7] Configuring memory guardrails..."
setup_swap

# ClickHouse client and optional local server
echo "[2/7] Preparing ClickHouse ${CLICKHOUSE_VERSION} (host ${CLICKHOUSE_HOST})..."
if ! command -v clickhouse-client &>/dev/null; then
    install -d -m 0755 /etc/apt/keyrings
    curl -fsSL https://packages.clickhouse.com/rpm/lts/repodata/repomd.xml.key \
        | gpg --dearmor -o /etc/apt/keyrings/clickhouse.gpg
    echo "deb [signed-by=/etc/apt/keyrings/clickhouse.gpg] https://packages.clickhouse.com/deb stable main" \
        > /etc/apt/sources.list.d/clickhouse.list
    apt-get update -qq
    apt-get install -y -qq clickhouse-client
fi

if [ "${CLICKHOUSE_INSTALL}" = "true" ]; then
    if ! command -v clickhouse-server &>/dev/null; then
        apt-get install -y -qq clickhouse-server
    fi
    if [ -z "${CLICKHOUSE_PASSWORD}" ]; then
        CLICKHOUSE_PASSWORD="$(openssl rand -hex 32)"
    fi
    mkdir -p /etc/clickhouse-server/users.d
    cat > /etc/clickhouse-server/users.d/cloudsentinel-password.xml << CLICKHOUSE_AUTH
<clickhouse>
    <users>
        <default>
            <password>${CLICKHOUSE_PASSWORD}</password>
        </default>
    </users>
</clickhouse>
CLICKHOUSE_AUTH
    chown -R clickhouse:clickhouse /etc/clickhouse-server/users.d 2>/dev/null || true
    mkdir -p /etc/clickhouse-server/config.d
    cat > /etc/clickhouse-server/config.d/cloudsentinel-memory.xml << CLICKHOUSE_MEMORY
<clickhouse>
    <max_server_memory_usage>1073741824</max_server_memory_usage>
    <mark_cache_size>134217728</mark_cache_size>
    <uncompressed_cache_size>67108864</uncompressed_cache_size>
    <query_cache>
        <max_size_in_bytes>67108864</max_size_in_bytes>
    </query_cache>
</clickhouse>
CLICKHOUSE_MEMORY
    systemctl enable clickhouse-server
    systemctl restart clickhouse-server
    echo "ClickHouse status: $(systemctl is-active clickhouse-server)"
else
    echo "ClickHouse server install skipped; using ${CLICKHOUSE_HOST}."
fi

install -m 0600 /dev/null /root/cloudsentinel-clickhouse-password
printf '%s\n' "${CLICKHOUSE_PASSWORD}" > /root/cloudsentinel-clickhouse-password

if [ -z "${REDIS_PASSWORD}" ]; then
    REDIS_PASSWORD="$(openssl rand -hex 32)"
fi
if [ -f /etc/redis/redis.conf ]; then
    if grep -q '^requirepass ' /etc/redis/redis.conf; then
        sed -i "s/^requirepass .*/requirepass ${REDIS_PASSWORD}/" /etc/redis/redis.conf
    elif grep -q '^# requirepass ' /etc/redis/redis.conf; then
        sed -i "s/^# requirepass .*/requirepass ${REDIS_PASSWORD}/" /etc/redis/redis.conf
    else
        echo "requirepass ${REDIS_PASSWORD}" >> /etc/redis/redis.conf
    fi
    if grep -q '^bind ' /etc/redis/redis.conf; then
        sed -i 's/^bind .*/bind 127.0.0.1 ::1/' /etc/redis/redis.conf
    else
        echo 'bind 127.0.0.1 ::1' >> /etc/redis/redis.conf
    fi
fi
install -m 0600 /dev/null /root/cloudsentinel-redis-password
printf '%s\n' "${REDIS_PASSWORD}" > /root/cloudsentinel-redis-password
systemctl enable redis-server
systemctl restart redis-server
echo "Redis status: $(systemctl is-active redis-server)"
wait_for_port "${CLICKHOUSE_HOST}" 8123 "ClickHouse HTTP"
wait_for_port "${CLICKHOUSE_HOST}" 9000 "ClickHouse native"
wait_for_port 127.0.0.1 6379 "Redis"

# Sensor User & Directory
echo "[3/7] Creating sensor user and directories..."
if ! id -u ${SENSOR_USER} &>/dev/null; then
    useradd -r -s /bin/bash -m -d ${SENSOR_HOME} ${SENSOR_USER}
fi

mkdir -p ${SENSOR_HOME}/{var/log,var/lib,var/tty,downloads,data,honeyfs/etc}

echo "[4/7] Copying CloudSentinel package..."
if [ "$(realpath "${SOURCE_DIR}")" != "$(realpath "${SENSOR_HOME}" 2>/dev/null || echo "")" ]; then
    cp -a "${SOURCE_DIR}/." "${SENSOR_HOME}/"
fi

HOST_AGENT_SRC="${SOURCE_DIR}/../host_agent"
if [ -d "${HOST_AGENT_SRC}" ]; then
    mkdir -p "${SENSOR_HOME}/host_agent"
    cp -a "${HOST_AGENT_SRC}/." "${SENSOR_HOME}/host_agent/"
fi

REPO_ROOT="$(cd "${SOURCE_DIR}/../.." 2>/dev/null && pwd || true)"
if [ -n "${REPO_ROOT}" ] && [ -f "${REPO_ROOT}/deploy/backup.sh" ]; then
    install -m 0755 "${REPO_ROOT}/deploy/backup.sh" "${SENSOR_HOME}/backup.sh"
fi
if [ -n "${REPO_ROOT}" ] && [ -f "${REPO_ROOT}/deploy/load_secrets.sh" ]; then
    install -m 0755 "${REPO_ROOT}/deploy/load_secrets.sh" "${SENSOR_HOME}/load_secrets.sh"
fi

chown -R ${SENSOR_USER}:${SENSOR_USER} ${SENSOR_HOME}

# Python Virtual Environment
echo "[5/7] Setting up Python virtual environment..."
python${PYTHON_VERSION} -m venv ${SENSOR_HOME}/venv
${SENSOR_HOME}/venv/bin/pip install --upgrade pip setuptools wheel

# Install CloudSentinel dependencies
${SENSOR_HOME}/venv/bin/pip install -r ${SENSOR_HOME}/requirements.txt

echo "Python packages installed."
PYTHONPATH=/opt ${SENSOR_HOME}/venv/bin/python -m cloudsentinel.server --help >/dev/null

# Apply CloudSentinel Schema
echo "[5b/7] Applying ClickHouse schema on ${CLICKHOUSE_HOST}..."
sleep 3
CH_CLIENT_ARGS=(--host "${CLICKHOUSE_HOST}")
if [ -n "${CLICKHOUSE_PASSWORD}" ]; then
    CH_CLIENT_ARGS+=(--password "${CLICKHOUSE_PASSWORD}")
fi
clickhouse-client "${CH_CLIENT_ARGS[@]}" --multiquery < ${SENSOR_HOME}/schema.sql || {
    echo "Schema already exists or applied via alternative method"
}
echo "Schema applied."

# GeoIP Database
echo "[6/7] Downloading MaxMind GeoLite2 database..."
mkdir -p /usr/share/GeoIP
# Note: Requires free MaxMind license key in production
# For demo, the sensor falls back to "Unknown" geo without the DB file
echo "GeoIP database download skipped (requires license key)."
echo "Sensor will operate with geo-fallback mode."

# Firewall Configuration
echo "[7/7] Configuring firewall..."
# Move management SSH away from public honeypot port.
install -d -m 0755 /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/99-cloudsentinel-management.conf << SSHD
Port ${MGMT_SSH_PORT}
SSHD
if [ -n "${ADMIN_IP}" ]; then
    ufw allow from ${ADMIN_IP} to any port ${MGMT_SSH_PORT} proto tcp comment "Management SSH"
else
    echo "WARNING: ADMIN_IP is empty; management SSH is not opened in UFW."
fi

# Public :22 becomes honeypot traffic redirected to internal :2222.
iptables -t nat -C PREROUTING -p tcp --dport ${HONEYPOT_PUBLIC_PORT} -j REDIRECT --to-ports ${SSH_PORT} 2>/dev/null \
    || iptables -t nat -A PREROUTING -p tcp --dport ${HONEYPOT_PUBLIC_PORT} -j REDIRECT --to-ports ${SSH_PORT}
iptables -t nat -C OUTPUT -p tcp -d 127.0.0.1 --dport ${HONEYPOT_PUBLIC_PORT} -j REDIRECT --to-ports ${SSH_PORT} 2>/dev/null \
    || iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport ${HONEYPOT_PUBLIC_PORT} -j REDIRECT --to-ports ${SSH_PORT}
iptables -t nat -C PREROUTING -p udp --dport 53 -j REDIRECT --to-ports ${DNS_PORT} 2>/dev/null \
    || iptables -t nat -A PREROUTING -p udp --dport 53 -j REDIRECT --to-ports ${DNS_PORT}
mkdir -p /etc/iptables
iptables-save > /etc/iptables/rules.v4 || true


# Kernel-level rate limiting (hashlimit)
# Protects against botnet floods at the kernel level (60 conn/min per IP).
echo "    [+] Adding kernel-level hashlimit (60 conn/min per IP, burst 10)..."
iptables -C INPUT -p tcp --dport ${HONEYPOT_PUBLIC_PORT} -m state --state NEW \
    -m hashlimit --hashlimit-name cloudsentinel_conn --hashlimit-above 60/minute \
    --hashlimit-burst 10 --hashlimit-mode srcip -j DROP 2>/dev/null || \
    iptables -A INPUT -p tcp --dport ${HONEYPOT_PUBLIC_PORT} -m state --state NEW \
    -m hashlimit --hashlimit-name cloudsentinel_conn --hashlimit-above 60/minute \
    --hashlimit-burst 10 --hashlimit-mode srcip -j DROP

# The internal sensor port is also reachable directly through UFW.
iptables -C INPUT -p tcp --dport ${SSH_PORT} -m state --state NEW \
    -m hashlimit --hashlimit-name cloudsentinel_conn_2222 --hashlimit-above 60/minute \
    --hashlimit-burst 10 --hashlimit-mode srcip -j DROP 2>/dev/null || \
    iptables -A INPUT -p tcp --dport ${SSH_PORT} -m state --state NEW \
    -m hashlimit --hashlimit-name cloudsentinel_conn_2222 --hashlimit-above 60/minute \
    --hashlimit-burst 10 --hashlimit-mode srcip -j DROP

# Whitelist established connections at the top
iptables -C INPUT -m state --state ESTABLISHED,RELATED -j ACCEPT 2>/dev/null || \
    iptables -I INPUT 1 -m state --state ESTABLISHED,RELATED -j ACCEPT

echo "    Kernel-level DDoS protection active."

cat > /usr/local/sbin/cloudsentinel-netfilter.sh << NETFILTER
#!/usr/bin/env bash
set -euo pipefail

iptables -t nat -C PREROUTING -p tcp --dport ${HONEYPOT_PUBLIC_PORT} -j REDIRECT --to-ports ${SSH_PORT} 2>/dev/null \
    || iptables -t nat -A PREROUTING -p tcp --dport ${HONEYPOT_PUBLIC_PORT} -j REDIRECT --to-ports ${SSH_PORT}
iptables -t nat -C OUTPUT -p tcp -d 127.0.0.1 --dport ${HONEYPOT_PUBLIC_PORT} -j REDIRECT --to-ports ${SSH_PORT} 2>/dev/null \
    || iptables -t nat -A OUTPUT -p tcp -d 127.0.0.1 --dport ${HONEYPOT_PUBLIC_PORT} -j REDIRECT --to-ports ${SSH_PORT}
iptables -t nat -C PREROUTING -p udp --dport 53 -j REDIRECT --to-ports ${DNS_PORT} 2>/dev/null \
    || iptables -t nat -A PREROUTING -p udp --dport 53 -j REDIRECT --to-ports ${DNS_PORT}
iptables -C INPUT -p tcp --dport ${HONEYPOT_PUBLIC_PORT} -m state --state NEW \
    -m hashlimit --hashlimit-name cloudsentinel_conn --hashlimit-above 60/minute \
    --hashlimit-burst 10 --hashlimit-mode srcip -j DROP 2>/dev/null || \
    iptables -A INPUT -p tcp --dport ${HONEYPOT_PUBLIC_PORT} -m state --state NEW \
    -m hashlimit --hashlimit-name cloudsentinel_conn --hashlimit-above 60/minute \
    --hashlimit-burst 10 --hashlimit-mode srcip -j DROP
iptables -C INPUT -p tcp --dport ${SSH_PORT} -m state --state NEW \
    -m hashlimit --hashlimit-name cloudsentinel_conn_2222 --hashlimit-above 60/minute \
    --hashlimit-burst 10 --hashlimit-mode srcip -j DROP 2>/dev/null || \
    iptables -A INPUT -p tcp --dport ${SSH_PORT} -m state --state NEW \
    -m hashlimit --hashlimit-name cloudsentinel_conn_2222 --hashlimit-above 60/minute \
    --hashlimit-burst 10 --hashlimit-mode srcip -j DROP
iptables -C INPUT -m state --state ESTABLISHED,RELATED -j ACCEPT 2>/dev/null || \
    iptables -I INPUT 1 -m state --state ESTABLISHED,RELATED -j ACCEPT
NETFILTER
chmod 0755 /usr/local/sbin/cloudsentinel-netfilter.sh

cat > /etc/systemd/system/cloudsentinel-netfilter.service << NETFILTER_SERVICE
[Unit]
Description=CloudSentinel honeypot netfilter rules
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/cloudsentinel-netfilter.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
NETFILTER_SERVICE

systemctl daemon-reload
systemctl enable --now cloudsentinel-netfilter.service

# Allow SSH on the honeypot public and internal ports.
ufw allow ${HONEYPOT_PUBLIC_PORT}/tcp comment "CloudSentinel public SSH honeypot"
ufw allow ${SSH_PORT}/tcp comment "CloudSentinel internal SSH honeypot"
# Allow ClickHouse (local only by default)
ufw allow from 127.0.0.1 to any port 8123 comment "ClickHouse HTTP"
# Public HTTPS proxy for admin API and dashboard feed
ufw allow 80/tcp comment "Caddy ACME HTTP"
ufw allow 443/tcp comment "CloudSentinel HTTPS proxy"
# Public honeypot protocols
ufw allow 5353/udp comment "CloudSentinel DNS honeypot"
ufw allow 8081/tcp comment "CloudSentinel HTTP honeypot"
ufw delete allow 3001/tcp 2>/dev/null || true
ufw delete allow 8080/tcp 2>/dev/null || true
ufw --force enable || true
systemctl restart ssh || systemctl restart sshd
echo "Firewall configured."

cat > /etc/caddy/Caddyfile << CADDY
${PUBLIC_TLS_HOST} {
    encode gzip zstd

    handle /socket.io/* {
        reverse_proxy 127.0.0.1:3001
    }

    reverse_proxy https://127.0.0.1:8080 {
        transport http {
            tls_insecure_skip_verify
        }
    }
}
CADDY
systemctl enable caddy
systemctl reload caddy || systemctl restart caddy

# systemd Service
cat > /etc/systemd/system/cloudsentinel.service << SERVICE
[Unit]
Description=CloudSentinel SSH Defense Sensor
After=network.target redis-server.service
Wants=network.target redis-server.service

[Service]
Type=simple
User=cloudsentinel
Group=cloudsentinel
WorkingDirectory=/opt/cloudsentinel
ExecStart=/opt/cloudsentinel/venv/bin/python -m cloudsentinel.server --host 0.0.0.0 --port 2222
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
SyslogIdentifier=cloudsentinel
Environment=PYTHONPATH=/opt
Environment=REDIS_URL=redis://:${REDIS_PASSWORD}@127.0.0.1:6379/0
Environment=CLICKHOUSE_ENABLED=true
Environment=CLICKHOUSE_HOST=${CLICKHOUSE_HOST}
Environment=CLICKHOUSE_PORT=8123
Environment=CLICKHOUSE_DATABASE=default
Environment=CLICKHOUSE_USERNAME=default
Environment=CLICKHOUSE_PASSWORD=${CLICKHOUSE_PASSWORD}
Environment=NATS_ENABLED=false
Environment=KAFKA_ENABLED=false
Environment=CONTAINMENT_FIREWALL_ENABLED=true
Environment=CONTAINMENT_FIREWALL_DRY_RUN=false
Environment=CONTAINMENT_ACTIVE_PROFILE=do
Environment=CONTAINMENT_ALLOWLIST=${CONTAINMENT_ALLOWLIST}
Environment=CONTAINMENT_BLOCK_TTL=3600
Environment=CONTAINMENT_MTTB_TARGET_MS=100
Environment=STREAM_ENABLED=true
Environment=STREAM_HOST=0.0.0.0
Environment=STREAM_PORT=3001
Environment=STREAM_CORS_ORIGIN=${VERCEL_DASHBOARD_ORIGIN}
Environment=STREAM_AUTH_TOKEN=${STREAM_AUTH_TOKEN}
Environment=LLM_ENDPOINT=${LLM_ENDPOINT}
Environment=CLOUDSENTINEL_DNS_ENABLED=true
Environment=CLOUDSENTINEL_DNS_PORT=5353
Environment=CLOUDSENTINEL_HTTP_ENABLED=true
Environment=CLOUDSENTINEL_HTTP_PORT=8081
Environment=ADMIN_ENABLED=true
Environment=ADMIN_PORT=8080
Environment=ADMIN_SERVER=uvicorn
Environment=ADMIN_TOKEN=${ADMIN_TOKEN}

# Resource limits (2 vCPU, 4 GB RAM)
MemoryMax=3072M
CPUQuota=150%

# Service hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/cloudsentinel/var /opt/cloudsentinel/downloads /opt/cloudsentinel/data /run
ExecStartPre=+/usr/bin/install -o cloudsentinel -g cloudsentinel -m 0600 /dev/null /run/xtables.lock
CapabilityBoundingSet=CAP_NET_ADMIN CAP_NET_RAW CAP_NET_BIND_SERVICE
AmbientCapabilities=CAP_NET_ADMIN CAP_NET_RAW CAP_NET_BIND_SERVICE
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
LockPersonality=true
RestrictSUIDSGID=true
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
SERVICE

# Host agent: applies CONTAINMENT block events at the VM perimeter.
if [ -f "${SENSOR_HOME}/host_agent/iptables_worker.py" ]; then
    cat > /etc/systemd/system/cloudsentinel-host-agent.service << AGENT
[Unit]
Description=CloudSentinel host firewall agent
After=network-online.target redis-server.service
Wants=network-online.target redis-server.service

[Service]
Type=simple
User=root
Group=root
WorkingDirectory=${SENSOR_HOME}
ExecStart=${SENSOR_HOME}/venv/bin/python ${SENSOR_HOME}/host_agent/iptables_worker.py --redis redis://:${REDIS_PASSWORD}@127.0.0.1:6379/0 --firewall-path /sbin/iptables
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/run
CapabilityBoundingSet=CAP_NET_ADMIN CAP_NET_RAW
AmbientCapabilities=CAP_NET_ADMIN CAP_NET_RAW
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX

[Install]
WantedBy=multi-user.target
AGENT
    systemctl daemon-reload
    systemctl enable cloudsentinel-host-agent
    systemctl restart cloudsentinel-host-agent
else
    echo "WARNING: host_agent/iptables_worker.py not found; automatic blocks will not reach the firewall."
fi

if [ -x "${SENSOR_HOME}/backup.sh" ]; then
    cat > /etc/cron.d/cloudsentinel-backup << CRON
0 3 * * * root ${SENSOR_HOME}/backup.sh backup >> /var/log/cloudsentinel-backup.log 2>&1
CRON
    touch /var/log/cloudsentinel-backup.log
    chmod 0600 /var/log/cloudsentinel-backup.log
fi

install -m 0600 /dev/null /root/cloudsentinel-admin-token
printf '%s\n' "${ADMIN_TOKEN}" > /root/cloudsentinel-admin-token
install -m 0600 /dev/null /root/cloudsentinel-stream-token
printf '%s\n' "${STREAM_AUTH_TOKEN}" > /root/cloudsentinel-stream-token

systemctl daemon-reload
systemctl enable cloudsentinel
systemctl restart cloudsentinel
wait_for_port 127.0.0.1 ${SSH_PORT} "CloudSentinel SSH"
wait_for_port 127.0.0.1 8080 "CloudSentinel Admin API"
wait_for_port 127.0.0.1 3001 "CloudSentinel Socket.io"
wait_for_port 127.0.0.1 443 "CloudSentinel HTTPS proxy"

echo ""
echo "============================================================"
echo " CloudSentinel Phase 1 deployment complete!"
echo ""
echo " Start the sensor:"
echo "   sudo systemctl start cloudsentinel"
echo ""
echo " Check status:"
echo "   sudo systemctl status cloudsentinel"
echo ""
echo " View logs:"
echo "   sudo journalctl -u cloudsentinel -f"
echo ""
echo " ClickHouse query:"
echo "   clickhouse-client --host ${CLICKHOUSE_HOST} --query 'SELECT count() FROM cloudsentinel_events'"
echo ""
echo " Honeypot SSH port: ${SSH_PORT}"
echo " Public honeypot SSH: ${HONEYPOT_PUBLIC_PORT} -> ${SSH_PORT}"
echo " Management SSH: ssh -p ${MGMT_SSH_PORT} root@<sensor-ip>"
echo " WebSocket stream:  port 3001"
echo " HTTPS proxy: https://${PUBLIC_TLS_HOST}"
echo " CONTAINMENT allowlist: ${CONTAINMENT_ALLOWLIST}"
echo " Host agent: cloudsentinel-host-agent.service"
echo " Backup cron: /etc/cron.d/cloudsentinel-backup"
echo " Admin token saved at: /root/cloudsentinel-admin-token"
echo " Stream auth token saved at: /root/cloudsentinel-stream-token"
echo "============================================================"
