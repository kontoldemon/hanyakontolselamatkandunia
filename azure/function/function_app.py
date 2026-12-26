"""Azure Function: create and remove CloudSentinel NSG block rules."""

from __future__ import annotations

import json
import logging
import os
import time
from datetime import UTC, datetime, timedelta

import azure.functions as func
from azure.identity import DefaultAzureCredential
from azure.mgmt.network import NetworkManagementClient
from azure.mgmt.network.models import SecurityRule
from azure.storage.queue import QueueClient

from block_logic import choose_priority, parse_rule_expiry, rule_name, validate_request

app = func.FunctionApp()

UNBLOCK_QUEUE = os.environ.get("UNBLOCK_QUEUE", "cloudsentinel-unblock")


def _network_client() -> NetworkManagementClient:
    return NetworkManagementClient(
        DefaultAzureCredential(),
        os.environ["AZURE_SUBSCRIPTION_ID"],
    )


def _queue_client() -> QueueClient:
    return QueueClient.from_connection_string(
        os.environ["AzureWebJobsStorage"],
        queue_name=UNBLOCK_QUEUE,
    )


def _create_block(
    ip: str,
    ttl: int,
    reason: str,
    event_time: datetime | None = None,
) -> str:
    client = _network_client()
    resource_group = os.environ["NSG_RESOURCE_GROUP"]
    nsg_name = os.environ["NSG_NAME"]
    name = rule_name(ip)
    expires_at = datetime.now(UTC) + timedelta(seconds=ttl)
    used = {
        int(rule.priority)
        for rule in client.security_rules.list(resource_group, nsg_name)
        if rule.priority is not None
    }
    rule = SecurityRule(
        priority=choose_priority(used),
        direction="Inbound",
        access="Deny",
        protocol="*",
        source_address_prefix=ip,
        source_port_range="*",
        destination_address_prefix="*",
        destination_port_range="*",
        description=f"CloudSentinel block until {expires_at:%Y-%m-%dT%H:%M:%SZ} ({reason[:60]})",
    )
    arm_start = time.perf_counter()
    client.security_rules.begin_create_or_update(
        resource_group,
        nsg_name,
        name,
        rule,
    ).result()
    arm_ms = round((time.perf_counter() - arm_start) * 1000.0, 2)
    completed_at = datetime.now(UTC)
    e2e_ms: float | None = None
    if event_time is not None:
        ev_utc = event_time if event_time.tzinfo is not None else event_time.replace(tzinfo=UTC)
        e2e_ms = round(max(0.0, (completed_at - ev_utc).total_seconds() * 1000.0), 2)

    _queue_client().send_message(
        json.dumps(
            {
                "rule": name,
                "ip": ip,
                "completed_at": completed_at.isoformat(),
                "arm_ms": arm_ms,
                "e2e_ms": e2e_ms,
            }
        ),
        visibility_timeout=ttl,
    )
    logging.info(
        "Created NSG rule %s for %s until %s (arm_ms=%.2f, e2e_ms=%s, completed_at=%s)",
        name,
        ip,
        expires_at.isoformat(),
        arm_ms,
        f"{e2e_ms:.2f}" if e2e_ms is not None else "n/a",
        completed_at.isoformat(),
    )
    return name


@app.event_grid_trigger(arg_name="event")
def block_ip(event: func.EventGridEvent) -> None:
    data = event.get_json()
    try:
        ip, ttl, reason = validate_request(
            data,
            os.environ.get("CLOUDSENTINEL_ALLOWLIST", ""),
        )
    except (AttributeError, TypeError, ValueError) as exc:
        logging.warning("Rejected Event Grid block request: %s", exc)
        return
    event_time = getattr(event, "event_time", None)
    _create_block(ip, ttl, reason, event_time=event_time if isinstance(event_time, datetime) else None)


@app.timer_trigger(
    schedule="0 */5 * * * *",
    arg_name="timer",
    run_on_startup=False,
)
def cleanup_expired(timer: func.TimerRequest) -> None:
    client = _network_client()
    resource_group = os.environ["NSG_RESOURCE_GROUP"]
    nsg_name = os.environ["NSG_NAME"]
    now = datetime.now(UTC)
    for rule in client.security_rules.list(resource_group, nsg_name):
        if not rule.name or not rule.name.startswith("cs-block-"):
            continue
        expires_at = parse_rule_expiry(rule.description or "")
        if expires_at is None or expires_at > now:
            continue
        try:
            client.security_rules.begin_delete(resource_group, nsg_name, rule.name).result()
            logging.info("Deleted expired NSG rule %s", rule.name)
        except Exception as exc:
            logging.warning("Expired rule delete failed for %s: %s", rule.name, exc)


@app.queue_trigger(
    arg_name="msg",
    queue_name=UNBLOCK_QUEUE,
    connection="AzureWebJobsStorage",
)
def unblock_ip(msg: func.QueueMessage) -> None:
    try:
        data = json.loads(msg.get_body().decode("utf-8"))
        name = str(data["rule"])
    except (AttributeError, KeyError, TypeError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        logging.warning("Ignored malformed unblock message: %s", exc)
        return
    client = _network_client()
    resource_group = os.environ["NSG_RESOURCE_GROUP"]
    nsg_name = os.environ["NSG_NAME"]
    try:
        rule = client.security_rules.get(resource_group, nsg_name, name)
    except Exception:
        return
    expires_at = parse_rule_expiry(getattr(rule, "description", "") or "")
    if expires_at is None or expires_at > datetime.now(UTC):
        logging.info("Skipping unblock for active or renewed rule %s", name)
        return
    try:
        client.security_rules.begin_delete(resource_group, nsg_name, name).result()
        logging.info("Deleted NSG rule %s", name)
    except Exception as exc:
        logging.warning("NSG rule delete failed for %s: %s", name, exc)
