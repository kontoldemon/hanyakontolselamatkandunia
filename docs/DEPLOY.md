# CloudSentinel Deployment Guide

> Status: Azure live deployment (single-node pilot) is running in `cloudsentinel-rg` (`eastasia`); both VMs auto-shutdown at 15:00 UTC / 23:00 MYT and stay off until started. The legacy Phase 1 droplet is offline and retired. Deploy on Azure only. For a zero-cost local demo, see `docs/LOCAL_DEMO.md`.

## Legacy Phase 1 (retired)

Phase 1 ran on a DigitalOcean droplet and was validated on 2026-05-26. That droplet is offline. DigitalOcean deployment is retired and is not supported for new deployments.

Use the Azure deployment below. For a zero-cost local demo, see `docs/LOCAL_DEMO.md`.

## Azure deployment

> This is the Azure target. The legacy Phase 1 DigitalOcean deployment is retired and must not be used.

### Architecture

<p align="center">
  <img src="images/azure-architecture.png" alt="Azure deployment architecture" width="900" />
</p>

```text
Internet
  -> Azure public IP + NSG
       :22 public, :2222 public, :8081 public, :53/udp public,
       :80/:443 admin, :22222 admin CIDR
  -> Azure sensor VM (Standard_B2als_v2)
       -> SSH honeypot :2222
       -> HTTP honeypot :8081
       -> DNS honeypot :53/udp -> :5353
       -> HASSH + GeoIP + MITRE + risk score
       -> CONTAINMENT decision
            -> Event Grid custom topic
                 -> Azure Function (managed identity)
                      -> NSG deny rule with TTL (priority 100-199)
                      -> storage queue -> delete rule after TTL
                      -> timer cleanup every 5 minutes
            -> self-hosted Redis Stream
                 -> private ClickHouse VM (Standard_B2als_v2, data subnet)
                 -> Socket.io stream :3001
                      -> Vercel dashboard
```

### Azure service map

| Service | Phase 1 | Phase 2 Azure target |
|---|---|---|
| Sensor | Azure VM `Standard_B2als_v2`, Ubuntu 24.04 |
| Event bus | Local Python call | Event Grid custom topic |
| CONTAINMENT blocking | iptables subprocess | Azure Function + NSG deny rule with TTL |
| Intelligence | Python dict | Same core; optional Microsoft Defender for Cloud posture |
| Database | Self-hosted ClickHouse | Self-hosted ClickHouse `Standard_B2als_v2` VM, private subnet |
| Dashboard | Vercel | Vercel (existing) |
| WebSocket | Local Socket.io | Same Socket.io on sensor VM |
| Backups | Local files | Azure Blob Storage |
| Secrets | `.env` / Vault / Infisical | Azure Key Vault + managed identity |
| IaC | Manual | Bicep |

### Step 1: Azure infrastructure (Bicep)

`infra/main.bicep` creates:

- A VNet with a public sensor subnet, a private data subnet, and a private endpoint subnet.
- A sensor NSG: public `22`, `2222`, `8081`, and `53/udp`; admin `22222` from `adminIpCidr`; `80`/`443`; then deny the rest.
- A data NSG: ClickHouse `8123`/`9000` and SSH from the sensor subnet only.
- A `Standard_B2ats_v2` Ubuntu 24.04 sensor VM by default (this deployment uses `Standard_B2als_v2`) with a public IP and a 64 GB data disk. Cloud-init mounts the disk at `/opt/cloudsentinel`.
- A `Standard_B2s` ClickHouse VM by default (this deployment uses `Standard_B2als_v2`) with no public IP and a 64 GB data disk.
- An Event Grid custom topic that accepts CloudEvents v1.0.
- A Python 3.12 Function App (Consumption) with a system-assigned managed identity and a custom NSG rule operator role scoped to the sensor NSG.
- A Storage account with a private `backups` container and a `cloudsentinel-unblock` queue.
- Log Analytics + Application Insights for Function traces and logs.
- A Key Vault with a private endpoint, public access disabled, the Event Grid endpoint/key, the ClickHouse password, and `Key Vault Secrets User` for the sensor VM.
- `Storage Blob Data Contributor` for the sensor VM.

Deploy it:

```bash
CH_PASSWORD="$(openssl rand -hex 32)"
az group create --name cloudsentinel-rg --location eastasia
az deployment group create \
  --resource-group cloudsentinel-rg \
  --template-file infra/main.bicep \
  --parameters \
      adminIpCidr="<your-public-ip>/32" \
      adminSshPublicKey="$(cat ~/.ssh/id_ed25519.pub)" \
      clickHousePassword="${CH_PASSWORD}" \
      llmApiKey="<provider-key>" \
      sensorVmSize="Standard_B2als_v2" \
      clickHouseVmSize="Standard_B2als_v2"
```

The student subscription in this project only allows `malaysiawest`, `eastasia`,
`indonesiacentral`, `japaneast`, and `indiasouthcentral`. Malaysia West blocks
B-series sizes for this subscription, so this deployment uses `eastasia` with the
`B2als_v2` overrides above.

`llmApiKey` is optional. Save `CH_PASSWORD`; the sensor installer needs the same
value. The deployment identity needs Owner or User Access Administrator for the
role assignments. Note the outputs: `sensorPublicIpAddress`,
`clickHousePrivateIp`, `functionAppName`, `appInsightsName`,
`eventGridTopicName`, `keyVaultName`.

The sensor data disk is mounted automatically by cloud-init. SSH to the sensor
and run the installer with the private ClickHouse host and password. The first
SSH login uses port `22`; after `deploy.sh`, management SSH moves to `22222`.

```bash
ssh azureuser@<sensor-public-ip>
sudo CLICKHOUSE_HOST="<clickhouse-private-ip>" CLICKHOUSE_INSTALL=false \
    CLICKHOUSE_PASSWORD="${CH_PASSWORD}" ADMIN_IP="<your-public-ip>" \
    PUBLIC_TLS_HOST="<sensorFqdn>" \
    VERCEL_DASHBOARD_ORIGIN="https://<dashboard-domain>" ./deploy.sh
```

The Bicep creates the Event Grid secrets, the ClickHouse password, and the LLM
key when supplied. The admin token is generated by `deploy.sh` and saved at
`/root/cloudsentinel-admin-token`; use the same value in the Vercel dashboard.
Install the Azure CLI on the sensor and copy the Key Vault secrets into `.env`
through the private endpoint:

```bash
curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash
sudo KEY_VAULT_NAME="<vault-name>" /opt/cloudsentinel/load_secrets.sh
```

`load_secrets.sh` copies the Event Grid endpoint/key, the ClickHouse
password, the storage account, and the backup container (`backups`). It enables
`EVENTGRID_ENABLED=true` when the Event Grid values are present. Restart
`cloudsentinel` after the script runs.

### Dashboard wiring

Caddy terminates TLS on port 443 and proxies both the admin API and Socket.io. Set these in the Vercel project:

```text
NEXT_PUBLIC_CLOUDSENTINEL_SOCKET_URL=https://<sensorFqdn>
CLOUDSENTINEL_STREAM_TOKEN=<same value as STREAM_AUTH_TOKEN>
CLOUDSENTINEL_ADMIN_API_URL=https://<sensorFqdn>
CLOUDSENTINEL_ADMIN_TOKEN=<contents of /root/cloudsentinel-admin-token>
OTP_SECRET=<long random value>
```

Set `STREAM_AUTH_TOKEN` in the sensor `.env` as well; both sides must match or the dashboard falls back to HTTP event polling. The dashboard fetches the token from the session-gated `/api/cloudsentinel/socket-token` route. `NEXT_PUBLIC_CLOUDSENTINEL_SOCKET_TOKEN` still works as a fallback, but it compiles the token into public JavaScript, so prefer `CLOUDSENTINEL_STREAM_TOKEN`.

`OTP_SECRET` is required in production. Login and verify return `503` if it is missing; there is no password or default-secret fallback.

Session replay is unlimited by default. Set `CLOUDSENTINEL_REPLAY_MAX_ENTRIES` in the sensor `.env` to a positive value only when a single session replay must be capped; `0` keeps it unlimited.

SSH connection limits default to 30 connections per IP and 500 total per 60-second window. Override them in the sensor `.env` with `CLOUDSENTINEL_MAX_CONNECTIONS_PER_IP`, `CLOUDSENTINEL_MAX_CONNECTIONS_TOTAL`, and `CLOUDSENTINEL_CONNECTION_WINDOW_SECONDS`. For a 500-connection concurrent demo from one IP, set `CLOUDSENTINEL_MAX_CONNECTIONS_PER_IP=600` and restart `cloudsentinel`; `stress_test.py` retries the second password prompt required by `CLOUDSENTINEL_AUTH_ACCEPT_AFTER=2`.

`VERCEL_DASHBOARD_ORIGIN` in the installer must match the dashboard origin so the stream CORS policy accepts it.

### Step 2: Deploy the Function and Event Grid subscription

The Function code is in `azure/function/`. If Azure Functions Core Tools
(`func`) is available, publish it to the Function App:

```bash
cd azure/function
func azure functionapp publish <functionAppName>
```

If `func` is not installed (the deployment machine does not have it), deploy a zip
with the Azure CLI instead:

```powershell
$stage = "$env:TEMP\cloudsentinel-function"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item azure\function\function_app.py,azure\function\block_logic.py,`
  azure\function\host.json,azure\function\requirements.txt -Destination $stage
Compress-Archive -Path "$stage\*" -DestinationPath "$env:TEMP\cloudsentinel-function.zip" -Force
az functionapp deployment source config-zip -g cloudsentinel-rg `
  -n <functionAppName> --src "$env:TEMP\cloudsentinel-function.zip" --build-remote true
```

The zip needs `function_app.py`, `block_logic.py`, `host.json`, and
`requirements.txt`. `--build-remote true` installs the Python dependencies.

Then create the Event Grid subscription that points at `block_ip`:

```bash
az deployment group create \
  --resource-group cloudsentinel-rg \
  --template-file infra/event-subscription.bicep \
  --parameters \
      eventGridTopicName="<eventGridTopicName>" \
      functionAppName="<functionAppName>"
```

Azure NSG block rules use priority 100-199; the static allow rules use 200-230. This ordering matters: Azure evaluates the lowest priority number first, so a block rule above an allow rule would never match.

The Function App settings from Bicep already include `NSG_RESOURCE_GROUP`,
`NSG_NAME`, `AZURE_SUBSCRIPTION_ID`, `UNBLOCK_QUEUE`, and
`CLOUDSENTINEL_ALLOWLIST`. The Function also runs `cleanup_expired` every five
minutes, which deletes expired `cs-block-*` rules if a queue message is lost. A
queued unblock reads the rule description and skips deletion while the rule is
still active, so a stale message cannot delete a renewed block.

### Current deployment (2026-11-28)

| Item | Value |
|---|---|
| Resource group | `cloudsentinel-rg`, `eastasia` |
| Sensor FQDN / IP | `cloudsentinel-4nxdgq72ncekc.eastasia.cloudapp.azure.com` / `20.205.118.45` |
| Public ports | `22` -> `2222`, `2222` direct, `8081` HTTP honeypot, `53/udp` -> `5353` DNS honeypot, `80`/`443` Caddy admin |
| Management SSH | `22222`, restricted to the operator CIDR |
| NSG order | dynamic blocks `100-199`; static allows `200-260`; default deny `4096` |
| ClickHouse | `10.20.2.4`, private data subnet, no public IP |
| Dashboard | `https://cloudsentinel.zis3c.dev` (Vercel) |
| Auto-shutdown | `15:00 UTC` / `23:00 MYT` daily for both VMs; **no auto-start** |
| Start/stop helper | `scripts/azure-vm.ps1 allocate`, `status`, `deallocate` |
| Cost | about `$0.14/day` deallocated; about `$0.105/hour` with both VMs running |

Start the VMs with `scripts/azure-vm.ps1 allocate` and wait for `/healthz` to
return `200` before testing. The static IP and FQDN survive deallocation.

### Step 3: Service migration

| Service | Local/Phase 1 behavior | Azure target behavior |
|---|---|---|
| CONTAINMENT coordinate | `containment.py` publishes to Redis | `containment.py` publishes a CloudEvent to Event Grid when enabled |
| Firewall adapter | iptables subprocess | Function creates/deletes NSG deny rules |
| Redis | Docker Redis | Native Redis on the sensor VM |
| ClickHouse | Docker ClickHouse | ClickHouse on the private data VM |
| Dashboard | Vercel | Same Vercel project |
| Secrets | `.env` | Key Vault through `load_secrets.sh` and the VM identity |

Keep `CONTAINMENT_FIREWALL_DRY_RUN=true` until the Function, Event Grid subscription,
and NSG role assignment are verified. The sensor and the Function both reject
private, loopback, link-local, multicast, and allowlisted IPs.

### Step 4: Cutover checks

1. Verify the sensor VM has no unexpected inbound ports.
2. Verify SSH port 22 redirects to the honeypot on 2222, and management SSH is restricted to the operator IP.
3. Trigger a high-risk event and confirm Event Grid delivers it to the `block_ip` Function.
4. Confirm the Function creates a `cs-block-*` NSG deny rule and that it is deleted after the TTL.
5. Confirm the Function identity has the custom NSG rule operator role on the sensor NSG.
6. Confirm Redis and ClickHouse are not publicly reachable; the admin API is reachable only through Caddy on port 443 and requires the admin token.
7. Confirm ClickHouse rows and dashboard totals match the truth window.
8. Run the MTTB benchmark and record the result. Note that this is the sensor-side publish time, not the full NSG write time.
9. Confirm a stale unblock queue message does not delete an active `cs-block-*` rule, and that `cleanup_expired` removes an expired test rule within five minutes.
10. Confirm `/metrics` returns `401` without a token and `200` with it; `/docs` and `/openapi.json` return `404`.
11. Confirm both VMs auto-shutdown at `15:00 UTC` and start again with `scripts/azure-vm.ps1 allocate`.

### Monitoring & Alerts

```bash
# View logs
journalctl -u cloudsentinel -f

# Prometheus metrics (admin token required)
TOKEN="$(sudo cat /root/cloudsentinel-admin-token)"
curl -H "Authorization: Bearer ${TOKEN}" http://localhost:8080/metrics

# Health check
curl http://localhost:8080/healthz

# Function traces (Application Insights)
az monitor app-insights query \
  --app <appInsightsName> \
  --resource-group cloudsentinel-rg \
  --analytics-query "traces | order by timestamp desc | take 50"
```

`/docs` and `/openapi.json` are disabled unless `CLOUDSENTINEL_ENABLE_DOCS=1`.

For a private ClickHouse VM, set `CLICKHOUSE_BACKUP_HOST` and `CLICKHOUSE_BACKUP_PORT` in the sensor `.env` before running `backup.sh` (staging: `10.20.2.4` and `9000`). The app's `CLICKHOUSE_PORT=8123` is HTTP; the native backup client uses port `9000`.

### Troubleshooting

| Issue | Fix |
|---|---|
| Port 22 already in use | `lsof -i :22` to find process, stop SSH server |
| Redis connection refused | `systemctl restart redis-server` (native) or `docker compose restart redis-plain` |
| ClickHouse connection refused | Check `CLICKHOUSE_HOST`, the data NSG, and `systemctl status clickhouse-server` on the data VM |
| Automatic blocks do nothing | Check `EVENTGRID_ENABLED`, the Event Grid subscription, Function logs, and the NSG role assignment. For non-Azure installs check `cloudsentinel-host-agent` |
| MTTB > 100ms | The recorded value is sensor-side. Check Event Grid delivery and Function NSG-write logs; for local installs check iptables |
| Function returns 403 from Azure | Confirm the Function identity has the custom NSG rule operator role on the sensor NSG and that `NSG_NAME`/`NSG_RESOURCE_GROUP` are set |
| No attacks showing | Check the NSG allows `22`, `2222`, `8081`, and `53/udp`, the VMs are allocated, and the sensor is listening: `curl ifconfig.me` |
| All ports closed / dashboard offline | Both VMs are deallocated by the 23:00 MYT auto-shutdown; run `scripts/azure-vm.ps1 status`, then `allocate` |
| Management SSH 22222 times out | The operator IP changed; update the NSG `Allow-Management-SSH` source and the UFW `22222/tcp` rule to the current IP |
| `/metrics` returns 401 | `/metrics` now requires the admin bearer token |
| Login or verify returns 503 | Set `OTP_SECRET` in the Vercel Production environment |
| NSG block not removed after TTL | Check the rule description expiry and the `cleanup_expired` timer; a stale unblock message skips a rule that is still active |
| Live dashboard still sends `Access-Control-Allow-Origin: *` | Redeploy from the current repo; the local `vercel.json` does not add that header |
| Dashboard totals look small | Check `CLOUDSENTINEL_TRUTH_WINDOW_HOURS` (0 means all time) and the `clickhouse_ok` field in `/readiness`. |
| Data missing after a ClickHouse outage | Check `var/lib/cloudsentinel/clickhouse_spill.jsonl`. The forwarder replays it when ClickHouse returns. |
