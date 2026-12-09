"""Query Service against the dev cluster (brief 5.2, item 3), and its SQL against real rows.

The service tests only read seed accounts. The SQL tests write a transfer and a top-up inside a
transaction on the primary and roll it back, so nothing they write is left for later tests.
"""

import csv
import io
import os
import subprocess
import sys
import time
import uuid
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

import asyncpg
import httpx2
import pytest
from wallet_contract.models.query import DirectionFilter
from wallet_contract.seed import seed_account_id

from tests.db.helpers import connect_init
from wallet_services.query import reads
from wallet_services.query.app import GUARD
from wallet_services.reads import TRANSACTION

pytestmark = pytest.mark.db

QUERY_PORT = 8013
URL = f"http://127.0.0.1:{QUERY_PORT}"
SEED = seed_account_id(1000)  # never written by any database test


@pytest.fixture(scope="module")
def query_service(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Path]:
    log = tmp_path_factory.mktemp("query-log") / "query.log"
    # Least privilege: the Query Service gets the reader password and nothing else.
    env = {k: v for k, v in os.environ.items() if k != "WALLET_WRITER_PASSWORD"}
    env["WALLET_PORT"] = str(QUERY_PORT)
    with log.open("wb") as out:
        proc = subprocess.Popen([sys.executable, "-m", "wallet_services.cli", "query"], env=env,
                                stdout=out, stderr=subprocess.STDOUT)
    try:
        end = time.monotonic() + 15
        while time.monotonic() < end:  # test harness readiness wait only
            try:
                if httpx2.get(f"{URL}/healthz", timeout=1.0, trust_env=False).status_code == 200:
                    break
            except httpx2.HTTPError:
                pass
            time.sleep(0.2)
        else:
            raise RuntimeError(log.read_text(encoding="utf-8"))
        yield log
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def _get(path: str, **params: Any) -> httpx2.Response:
    return httpx2.get(f"{URL}{path}", params=params, timeout=10.0, trust_env=False)


def test_q1_q_matches_any_part_of_a_name_ignoring_case_and_treats_wildcards_as_text(query_service: Path) -> None:
    found = _get("/api/query/accounts", q="EED ACCOUNT 1000").json()
    assert str(SEED) in {item["id"] for item in found["items"]}
    assert all("seed account 1000" in item["owner_name"].lower() for item in found["items"])
    assert _get("/api/query/accounts", q="%").json() == {"items": [], "next_cursor": None}


def test_q2_answers_from_a_replica_and_s1_says_replica(query_service: Path) -> None:
    response = _get(f"/api/query/accounts/{SEED}")
    assert response.status_code == 200, response.text
    assert response.json()["owner_name"] == "Seed account 1000"
    status = _get("/api/status/query").json()
    assert (status["service"], status["db_reachable"], status["db_role"]) == ("query", True, "replica")
    assert "query.refused" not in query_service.read_text(encoding="utf-8")


def test_every_route_answers_with_its_contract_shape(query_service: Path) -> None:
    first = _get("/api/query/accounts", limit=3).json()
    assert len(first["items"]) == 3 and first["next_cursor"]
    second = _get("/api/query/accounts", limit=3, cursor=first["next_cursor"]).json()
    assert {i["id"] for i in first["items"]}.isdisjoint(i["id"] for i in second["items"])
    for direction in (None, "in", "out"):
        params = {"direction": direction} if direction else {}
        assert _get(f"/api/query/accounts/{SEED}/transactions", **params).status_code == 200
    assert _get(f"/api/query/transactions/{uuid.uuid4()}").status_code == 404
    summary = _get(f"/api/query/accounts/{SEED}/summary", month="2026-11").json()
    assert summary["time_zone"] == "Asia/Kuala_Lumpur"
    export = _get(f"/api/query/accounts/{SEED}/export.csv", **{"from": "2026-11-01", "to": "2026-11-30"})
    assert export.status_code == 200 and export.text.startswith("id,created_at,direction")
    assert _get(f"/api/query/accounts/{SEED}/recipients").json() == {"items": []}
    assert _get(f"/api/query/accounts/{uuid.uuid4()}/transactions").status_code == 404
    assert "db.failed" not in query_service.read_text(encoding="utf-8")


# ---- the SQL against real rows, rolled back -----------------------------------------------------

ME, YOU = seed_account_id(990), seed_account_id(991)
# 23:30 on 31 Oct in UTC is 07:30 on 1 Nov in Kuala Lumpur: the month boundary must put it in November.
EDGE = datetime(2026, 10, 31, 23, 30, tzinfo=UTC)


@pytest.fixture
async def rows() -> AsyncIterator[tuple[asyncpg.Connection, dict[str, uuid.UUID]]]:
    conn = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    tr = conn.transaction()
    await tr.start()
    ids = {"sent": uuid.uuid4(), "received": uuid.uuid4(), "topup": uuid.uuid4()}
    try:
        await conn.execute(
            """INSERT INTO transactions (id, kind, from_account_id, to_account_id, amount, reference,
                                         from_balance_after, to_balance_after, created_at) VALUES
               ($1, 'transfer', $4, $5, 5, 'rent, "nov"', 1, 1, $6::timestamptz + interval '2 minutes'),
               ($2, 'transfer', $5, $4, 7, NULL, 1, 1, $6::timestamptz + interval '1 minute'),
               ($3, 'topup', NULL, $4, 11, NULL, NULL, 1, $6::timestamptz)""",
            ids["sent"], ids["received"], ids["topup"], ME, YOU, EDGE,
        )
        yield conn, ids
    finally:
        await tr.rollback()
        await conn.close()


async def test_q3_sql_directions_and_names(rows: tuple[asyncpg.Connection, dict[str, uuid.UUID]]) -> None:
    conn, ids = rows
    everything = await reads.history(conn, ME, None, 20, None)
    assert everything is not None
    assert [(r.id, r.direction.value, r.counterparty_name) for r in everything.items] == [
        (ids["sent"], "sent", "Seed account 0991"), (ids["received"], "received", "Seed account 0991"),
        (ids["topup"], "topup", None),
    ]
    incoming = await reads.history(conn, ME, DirectionFilter.IN, 20, None)
    outgoing = await reads.history(conn, ME, DirectionFilter.OUT, 20, None)
    assert [r.id for r in incoming.items] == [ids["received"], ids["topup"]]  # type: ignore[union-attr]
    assert [r.id for r in outgoing.items] == [ids["sent"]]  # type: ignore[union-attr]


async def test_q3_sql_keyset_pages(rows: tuple[asyncpg.Connection, dict[str, uuid.UUID]]) -> None:
    conn, ids = rows
    first = await reads.history(conn, ME, None, 2, None)
    assert first is not None and first.next_cursor is not None
    from wallet_services import cursor

    second = await reads.history(conn, ME, None, 2, cursor.decode("q3", first.next_cursor))
    assert [r.id for r in second.items] == [ids["topup"]] and second.next_cursor is None  # type: ignore[union-attr]


async def test_q4_and_t3_sql(rows: tuple[asyncpg.Connection, dict[str, uuid.UUID]]) -> None:
    conn, ids = rows
    topup = await conn.fetchrow(TRANSACTION, ids["topup"])
    assert (topup["kind"], topup["from_name"], topup["to_name"]) == ("topup", None, "Seed account 0990")


async def test_q5_sql_month_boundary_in_kuala_lumpur(rows: tuple[asyncpg.Connection, dict[str, uuid.UUID]]) -> None:
    conn, _ = rows
    november = await reads.summary(conn, ME, "2026-11")
    october = await reads.summary(conn, ME, "2026-10")
    # All three rows fall on 1 Nov in Kuala Lumpur; money_in includes the top-up.
    assert (november.money_in, november.money_out) == (Decimal("18.0000"), Decimal("5.0000"))  # type: ignore[union-attr]
    assert (october.money_in, october.money_out) == (Decimal("0"), Decimal("0"))  # type: ignore[union-attr]
    assert await reads.summary(conn, uuid.uuid4(), "2026-11") is None


async def test_q6_sql_kuala_lumpur_days(rows: tuple[asyncpg.Connection, dict[str, uuid.UUID]]) -> None:
    conn, _ = rows
    nov_first = await reads.export_rows(conn, ME, date(2026, 11, 1), date(2026, 11, 1))
    oct_last = await reads.export_rows(conn, ME, date(2026, 10, 31), date(2026, 10, 31))
    assert nov_first is not None and len(nov_first[0]) == 3 and nov_first[1] is False
    assert oct_last == ([], False)
    from wallet_services.query.app import _render_csv

    parsed = list(csv.reader(io.StringIO(_render_csv(*nov_first))))
    assert parsed[1][-1] == 'rent, "nov"'


async def test_q7_sql(rows: tuple[asyncpg.Connection, dict[str, uuid.UUID]]) -> None:
    conn, _ = rows
    result = await reads.recipients(conn, ME, 5)
    assert [(r.account_id, r.owner_name) for r in result.items] == [(YOU, "Seed account 0991")]  # type: ignore[union-attr]


async def test_guard_sql_on_the_primary_says_not_in_recovery(rows: tuple[asyncpg.Connection, dict[str, uuid.UUID]]) -> None:
    conn, _ = rows
    in_recovery, server = await conn.fetchrow(GUARD)
    assert in_recovery is False and isinstance(server, str)
    assert "/" not in server  # a bare IP, no prefix length
