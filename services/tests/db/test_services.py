"""Phase C database tests (brief C5): both services as real uvicorn processes against PgBouncer."""

import asyncio
import json
import os
import subprocess
import sys
import time
import uuid
from collections.abc import Iterator
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx2
import pytest
from wallet_contract.seed import seed_account_id

from tests.db.helpers import connect_init

pytestmark = pytest.mark.db

ACCOUNT_PORT = 8011
TRANSACTION_PORT = 8012
TX_URL = f"http://127.0.0.1:{TRANSACTION_PORT}"
ACCOUNT_URL = f"http://127.0.0.1:{ACCOUNT_PORT}"

# Seed accounts used here. The demo accounts 1 to 5 and account 1000 are left alone.
PLAIN = (seed_account_id(10), seed_account_id(11))
DEADLOCK = (seed_account_id(20), seed_account_id(21))
DUPLICATE = (seed_account_id(30), seed_account_id(31))


def _start(command: str, port: int, log: Path) -> subprocess.Popen[bytes]:
    # No Notification Service runs here: N1 fails to connect and is counted as dropped, never failing a transfer.
    env = {**os.environ, "WALLET_PORT": str(port), "WALLET_ACCOUNT_URL": ACCOUNT_URL,
           "WALLET_NOTIFICATION_URL": "http://127.0.0.1:1"}
    with log.open("wb") as out:
        return subprocess.Popen(
            [sys.executable, "-m", "wallet_services.cli", command], env=env, stdout=out, stderr=subprocess.STDOUT
        )


def _wait_healthy(url: str, deadline_s: float = 15.0) -> None:
    # Test harness readiness wait only; the services themselves never retry.
    end = time.monotonic() + deadline_s
    while time.monotonic() < end:
        try:
            if httpx2.get(f"{url}/healthz", timeout=1.0, trust_env=False).status_code == 200:
                return
        except httpx2.HTTPError:
            pass
        time.sleep(0.2)
    raise RuntimeError(f"{url} did not become healthy")


@pytest.fixture(scope="module")
def services(tmp_path_factory: pytest.TempPathFactory) -> Iterator[dict[str, Path]]:
    logs = tmp_path_factory.mktemp("service-logs")
    procs = [
        _start("account", ACCOUNT_PORT, logs / "account.log"),
        _start("transaction", TRANSACTION_PORT, logs / "transaction.log"),
    ]
    try:
        _wait_healthy(ACCOUNT_URL)
        _wait_healthy(TX_URL)
        yield {"account": logs / "account.log", "transaction": logs / "transaction.log"}
    finally:
        for proc in procs:
            proc.terminate()
            proc.wait(timeout=10)


def _client() -> httpx2.AsyncClient:
    return httpx2.AsyncClient(base_url=TX_URL, timeout=httpx2.Timeout(10.0), trust_env=False)


def _transfer(sender: uuid.UUID, receiver: uuid.UUID, amount: str, transfer_id: uuid.UUID | None = None) -> dict[str, Any]:
    return {"id": str(transfer_id or uuid.uuid4()), "from_account_id": str(sender), "to_account_id": str(receiver), "amount": amount}


async def _balances(*ids: uuid.UUID) -> dict[uuid.UUID, Decimal]:
    conn = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    try:
        rows = await conn.fetch("SELECT id, balance FROM accounts WHERE id = ANY($1::uuid[])", list(ids))
    finally:
        await conn.close()
    return {row["id"]: row["balance"] for row in rows}


async def _rows(transfer_id: str) -> list[dict[str, Any]]:
    conn = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    try:
        return [dict(r) for r in await conn.fetch("SELECT * FROM transactions WHERE id = $1", uuid.UUID(transfer_id))]
    finally:
        await conn.close()


async def _transaction_count() -> int:
    conn = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    try:
        return await conn.fetchval("SELECT count(*) FROM transactions")
    finally:
        await conn.close()


def _events(log: Path, event_type: str) -> list[dict[str, Any]]:
    lines = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines() if line.startswith("{")]
    return [line for line in lines if line["event_type"] == event_type]


async def test_transfer_moves_both_balances_and_writes_one_row(services: dict[str, Path]) -> None:
    sender, receiver = PLAIN
    before = await _balances(sender, receiver)
    body = _transfer(sender, receiver, "12.34")
    async with _client() as client:
        response = await client.post("/api/transfers", json=body)
    assert response.status_code == 201, response.text
    after = await _balances(sender, receiver)
    assert after[sender] == before[sender] - Decimal("12.34")
    assert after[receiver] == before[receiver] + Decimal("12.34")
    rows = await _rows(body["id"])
    assert len(rows) == 1
    assert rows[0]["from_balance_after"] == after[sender]
    assert response.json()["from_balance_after"] == f"{after[sender]:.4f}"


async def test_repeat_returns_200_and_a_different_payload_409(services: dict[str, Path]) -> None:
    sender, receiver = PLAIN
    body = _transfer(sender, receiver, "1.5")
    async with _client() as client:
        first = await client.post("/api/transfers", json=body)
        again = await client.post("/api/transfers", json={**body, "amount": "1.50"})
        conflict = await client.post("/api/transfers", json={**body, "amount": "2.00"})
    assert first.status_code == 201
    assert again.status_code == 200 and again.json() == first.json()
    assert conflict.status_code == 409 and conflict.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"
    assert len(await _rows(body["id"])) == 1


async def test_insufficient_funds_writes_nothing(services: dict[str, Path]) -> None:
    sender, receiver = PLAIN
    before = (await _balances(sender, receiver), await _transaction_count())
    async with _client() as client:
        response = await client.post("/api/transfers", json=_transfer(sender, receiver, "999999999.00"))
    assert response.status_code == 422 and response.json()["error"]["code"] == "INSUFFICIENT_FUNDS"
    assert (await _balances(sender, receiver), await _transaction_count()) == before


async def test_opposite_transfers_never_deadlock(services: dict[str, Path]) -> None:
    a, b = DEADLOCK
    before = await _balances(a, b)
    # Alternate directions so A->B and B->A are always in flight together.
    bodies = [_transfer(a, b, "1.00") if n % 2 == 0 else _transfer(b, a, "1.00") for n in range(100)]
    # At most 10 in flight, the pool size. With all 100 at once, the fixed 2 s timeouts shed
    # load over the port-forward (CC-091): that is the design, not a deadlock.
    in_flight = asyncio.Semaphore(10)

    async def post(client: httpx2.AsyncClient, body: dict[str, Any]) -> httpx2.Response:
        async with in_flight:
            return await client.post("/api/transfers", json=body)

    async with _client() as client:
        responses = await asyncio.gather(*(post(client, body) for body in bodies))
    statuses = [r.status_code for r in responses]
    assert statuses.count(201) == 100, {s: statuses.count(s) for s in set(statuses)}
    assert await _balances(a, b) == before  # 50 each way at RM 1.00
    failed = _events(services["transaction"], "transfer.failed")
    assert not [e for e in failed if e["attrs"].get("sqlstate") == "40P01"]


async def test_concurrent_duplicates_write_one_row(services: dict[str, Path]) -> None:
    body = _transfer(*DUPLICATE, "3.00")
    async with _client() as client:
        responses = await asyncio.gather(*(client.post("/api/transfers", json=body) for _ in range(10)))
    statuses = sorted(r.status_code for r in responses)
    assert statuses.count(201) == 1 and statuses.count(200) == 9, statuses
    assert len({json.dumps(r.json(), sort_keys=True) for r in responses}) == 1
    assert len(await _rows(body["id"])) == 1


async def test_statement_cache_off_survives_transaction_pooling(services: dict[str, Path]) -> None:
    async with httpx2.AsyncClient(base_url=ACCOUNT_URL, timeout=httpx2.Timeout(10.0), trust_env=False) as client:
        statuses = [(await client.get(f"/api/accounts/{seed_account_id(40 + n % 5)}")).status_code for n in range(200)]
    assert statuses == [200] * 200
    log = services["account"].read_text(encoding="utf-8")
    assert "prepared statement" not in log


async def test_s1_on_both_services_reports_the_primary(services: dict[str, Path]) -> None:
    async with httpx2.AsyncClient(timeout=httpx2.Timeout(10.0), trust_env=False) as client:
        account = (await client.get(f"{ACCOUNT_URL}/api/status/account")).json()
        transaction = (await client.get(f"{TX_URL}/api/status/transaction")).json()
    for body in (account, transaction):
        assert (body["db_reachable"], body["db_role"]) == (True, "primary")
