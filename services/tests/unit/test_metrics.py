"""/metrics on all four services after one request each (brief 4.11, D167)."""

import re
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.unit.fakes import SETTINGS, FakeConn, FakePool, TaggedConn, factory
from wallet_services.account.app import create_app as account_app
from wallet_services.notification.app import create_app as notification_app
from wallet_services.query.app import create_app as query_app
from wallet_services.settings import ServiceSettings
from wallet_services.transaction.app import create_app as transaction_app

ID = uuid.UUID("44444444-4444-4444-8444-444444444444")
AT = datetime(2026, 1, 1, tzinfo=UTC)
UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
SHARED = ("wallet_requests_total", "wallet_request_seconds_bucket", "wallet_db_errors_total", "wallet_events_dropped_total")
NEW = ("wallet_query_refused_total", "notifications_dropped_total")


def _apps() -> dict[str, tuple[FastAPI, str]]:
    row = {"id": ID, "owner_name": "A", "currency": "MYR", "balance": Decimal("1.0000"), "created_at": AT, "updated_at": AT}
    reader = ServiceSettings(pool_host="db.test", pool_port=6432, port=8000, reader_password="r")
    return {
        "account": (account_app(SETTINGS, pool_factory=factory(FakePool(FakeConn(row=row)))), f"/api/accounts/{ID}"),
        "transaction": (
            transaction_app(SETTINGS, pool_factory=factory(FakePool(TaggedConn({"transaction": None}))),
                            transport=httpx2.MockTransport(lambda _r: httpx2.Response(500)),
                            notification_transport=httpx2.MockTransport(lambda _r: httpx2.Response(204))),
            f"/api/transactions/{ID}",
        ),
        "query": (query_app(reader, pool_factory=factory(FakePool(TaggedConn({"q2": row})))), f"/api/query/accounts/{ID}"),
        "notification": (
            notification_app(SETTINGS, pool_factory=factory(FakePool(TaggedConn({"n2-first": [{"unread": 0, "id": None}]})))),
            f"/api/notifications?account_id={ID}",
        ),
    }


@pytest.mark.parametrize("service", ["account", "transaction", "query", "notification"])
def test_metrics_after_one_request(service: str) -> None:
    app, path = _apps()[service]
    with TestClient(app) as client:
        assert client.get(path).status_code in (200, 404)
        text = client.get("/metrics").text
    for name in (*SHARED, *NEW):
        assert name in text, name
    template = path.split("?")[0].replace(str(ID), "{account_id}" if "accounts" in path else "{transaction_id}")
    assert f'route="{template}"' in text or 'route="/api/notifications"' in text
    # D167: no label carries an ID. The only UUIDs allowed are none at all.
    assert not UUID_RE.search(text)


def test_new_counters_have_only_their_reason_and_route_labels() -> None:
    from wallet_services.metrics import NOTIFICATIONS_DROPPED, QUERY_REFUSED

    def labels(metric: Any) -> tuple[str, ...]:
        return tuple(metric._labelnames)  # noqa: SLF001

    assert labels(NOTIFICATIONS_DROPPED) == ("reason",)
    assert labels(QUERY_REFUSED) == ("route",)


# ---- series exist at 0 from the first scrape (stop 2 review, item 1) -----------------------------

_FRESH_SCRAPE = """
import sys
sys.path.insert(0, ".")
from fastapi.testclient import TestClient
from tests.unit.fakes import SETTINGS, FakePool, factory
from wallet_services.account.app import create_app
with TestClient(create_app(SETTINGS, pool_factory=factory(FakePool()))) as client:
    sys.stdout.write("=== METRICS ===" + client.get("/metrics/").text)
"""

EXPECTED_AT_ZERO = (
    'wallet_db_errors_total{code="DB_UNAVAILABLE"} 0.0',
    'wallet_db_errors_total{code="INTERNAL_ERROR"} 0.0',
    *(f'wallet_upstream_errors_total{{reason="{r}"}} 0.0' for r in ("timeout", "connect", "transport", "bad_body")),
    *(f'wallet_query_refused_total{{route="q{n}"}} 0.0' for n in range(1, 8)),
    *(f'notifications_dropped_total{{reason="{r}"}} 0.0' for r in ("timeout", "connect", "status", "other")),
)


def test_labelled_counters_exist_at_zero_before_any_request() -> None:
    # A fresh process: the default registry is per process, and other tests here have touched it.
    import subprocess
    import sys
    from pathlib import Path

    services_dir = Path(__file__).resolve().parents[2]
    done = subprocess.run([sys.executable, "-c", _FRESH_SCRAPE], cwd=services_dir, capture_output=True,
                          text=True, timeout=60, check=True)
    text = done.stdout.split("=== METRICS ===", 1)[1]
    lines = set(text.splitlines())
    missing = [line for line in EXPECTED_AT_ZERO if line not in lines]
    assert not missing, missing
    # status_<code> upstream reasons are open-ended, so none is created in advance.
    assert 'reason="status_' not in text


def test_preinitialised_db_codes_cover_everything_classify_returns() -> None:
    import asyncpg
    from asyncpg import exceptions as pg

    from wallet_services.db import classify_db_error
    from wallet_services.metrics import DB_ERROR_CODES

    samples = [TimeoutError(), OSError(), asyncpg.InterfaceError("connection is closed"), pg.AdminShutdownError("x"),
               pg.QueryCanceledError("x"), pg.UndefinedColumnError("x"), RuntimeError("x")]
    produced = {classify_db_error(e).value for e in samples} | {classify_db_error(RuntimeError(), commit_sent=True).value}
    assert produced == set(DB_ERROR_CODES)
