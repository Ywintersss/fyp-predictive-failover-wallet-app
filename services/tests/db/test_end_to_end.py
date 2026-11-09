"""All four services as local processes against the dev cluster (brief 5.2, item 4).

A1 opens an account, T2 tops it up, T1 sends from it to a seed account, T3 reads both rows, N2
shows the receiver's notice and N3 marks it read. Q2 then reads the account from a replica.
What this writes stays until the next reset; no later test depends on it.
"""

import json
import os
import subprocess
import sys
import time
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import httpx2
import pytest
from wallet_contract.seed import seed_account_id

pytestmark = pytest.mark.db

PORTS = {"account": 8021, "transaction": 8022, "query": 8023, "notification": 8024}
URL = {name: f"http://127.0.0.1:{port}" for name, port in PORTS.items()}
RECEIVER = seed_account_id(950)


def _start(command: str, log: Path) -> subprocess.Popen[bytes]:
    env = {**os.environ, "WALLET_PORT": str(PORTS[command]), "WALLET_ACCOUNT_URL": URL["account"],
           "WALLET_NOTIFICATION_URL": URL["notification"]}
    if command == "query":
        env.pop("WALLET_WRITER_PASSWORD", None)  # least privilege
    with log.open("wb") as out:
        return subprocess.Popen([sys.executable, "-m", "wallet_services.cli", command], env=env,
                                stdout=out, stderr=subprocess.STDOUT)


def _until(check: Callable[[], Any], what: str, deadline_s: float = 10.0) -> Any:
    """Test harness wait for an eventually true condition (readiness, a background task, replica lag)."""
    end = time.monotonic() + deadline_s
    while time.monotonic() < end:
        try:
            result = check()
            if result:
                return result
        except httpx2.HTTPError:
            pass
        time.sleep(0.2)
    raise AssertionError(f"timed out waiting for {what}")


@pytest.fixture(scope="module")
def services(tmp_path_factory: pytest.TempPathFactory) -> Iterator[dict[str, Path]]:
    logs = tmp_path_factory.mktemp("e2e-logs")
    paths = {name: logs / f"{name}.log" for name in PORTS}
    procs = [_start(name, paths[name]) for name in PORTS]
    try:
        for name in PORTS:
            _until(lambda n=name: httpx2.get(f"{URL[n]}/healthz", timeout=1.0, trust_env=False).status_code == 200,
                   f"{name} to start", 15.0)
        yield paths
    finally:
        for proc in procs:
            proc.terminate()
            proc.wait(timeout=10)


def _call(method: str, service: str, path: str, **kwargs: Any) -> httpx2.Response:
    return httpx2.request(method, f"{URL[service]}{path}", timeout=10.0, trust_env=False, **kwargs)


def _events(log: Path, event_type: str) -> list[dict[str, Any]]:
    lines = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines() if line.startswith("{")]
    return [line for line in lines if line["event_type"] == event_type]


def test_a1_t2_t1_t3_n2_n3_q2(services: dict[str, Path]) -> None:
    account_id = str(uuid.uuid4())
    opened = _call("POST", "account", "/api/accounts", json={"id": account_id, "owner_name": "End To End"})
    assert opened.status_code == 201, opened.text
    assert opened.json()["balance"] == "0.0000"
    assert _call("POST", "account", "/api/accounts", json={"id": account_id, "owner_name": "End To End"}).status_code == 200

    topup_id = str(uuid.uuid4())
    topup = _call("POST", "transaction", "/api/topups", json={"id": topup_id, "account_id": account_id, "amount": "100.00"})
    assert (topup.status_code, topup.json()["balance_after"]) == (201, "100.0000"), topup.text

    transfer_id = str(uuid.uuid4())
    run_id = "r-20261109T120000Z-e2e1"
    transfer = _call("POST", "transaction", "/api/transfers", headers={"X-Run-Id": run_id},
                     json={"id": transfer_id, "from_account_id": account_id, "to_account_id": str(RECEIVER), "amount": "12.34"})
    assert (transfer.status_code, transfer.json()["from_balance_after"]) == (201, "87.6600"), transfer.text

    t3 = _call("GET", "transaction", f"/api/transactions/{transfer_id}").json()
    assert (t3["kind"], t3["from_name"], t3["to_name"]) == ("transfer", "End To End", "Seed account 0950")
    assert _call("GET", "transaction", f"/api/transactions/{topup_id}").json()["from_name"] is None

    def notice() -> dict[str, Any] | None:
        page = _call("GET", "notification", "/api/notifications", params={"account_id": str(RECEIVER)}).json()
        return next((item for item in page["items"] if item["transaction_id"] == transfer_id), None)

    found = _until(notice, "the N1 notice")
    assert (found["message"], found["amount"], found["read"]) == ("Received RM 12.34", "12.3400", False)

    marked = _call("POST", "notification", "/api/notifications/read",
                   json={"account_id": str(RECEIVER), "up_to_id": found["id"]})
    assert marked.status_code == 200 and marked.json()["unread_count"] == 0
    assert notice()["read"] is True  # type: ignore[index]  # the next N2 sees it: both read the primary

    replica = _until(lambda: (r := _call("GET", "query", f"/api/query/accounts/{account_id}")).status_code == 200
                     and r.json()["balance"] == "87.6600" and r.json(), "the replica to catch up")
    assert replica["owner_name"] == "End To End"

    # Nothing was dropped or refused. (Header forwarding on N1 is checked in tests/unit/test_n1_call.py.)
    assert _events(services["transaction"], "notification.dropped") == []
    assert _events(services["query"], "query.refused") == []
