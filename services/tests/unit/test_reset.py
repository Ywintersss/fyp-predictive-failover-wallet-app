"""db-reset without a database: the transaction's statements, the replica wait and the step events (brief 4.2)."""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import pytest

from wallet_services.dbinit import migrate, reset, seed
from wallet_services.settings import ResetSettings

SETTINGS = ResetSettings(
    host="db.test", port=5000, replicas=2, timeout_s=5, superuser_password="su-secret", owner_password="owner-secret"
)
TARGET_LSN = 0x3000060


class ScriptedConn:
    """Answers by the first matching SQL fragment and records every statement in order."""

    def __init__(self, answers: dict[str, Any] | None = None) -> None:
        self.answers = answers or {}
        self.log: list[tuple[str, tuple[Any, ...]]] = []
        self.in_transaction = False
        self.transactions = 0
        self.closed = False

    def _answer(self, query: str, args: tuple[Any, ...]) -> Any:
        self.log.append((" ".join(query.split()), args))
        for fragment, answer in self.answers.items():
            if fragment in query:
                if isinstance(answer, BaseException):
                    raise answer
                return answer(*args) if callable(answer) else answer
        return None

    async def fetchval(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    async def fetchrow(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    async def fetch(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    async def execute(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    @asynccontextmanager
    async def _tx(self) -> AsyncIterator[None]:
        self.in_transaction = True
        self.transactions += 1
        try:
            yield
        finally:
            self.in_transaction = False

    def transaction(self) -> Any:
        return self._tx()

    async def close(self) -> None:
        self.closed = True


def _owner_conn(**overrides: Any) -> ScriptedConn:
    applied = {f.version: f.sha256 for f in migrate.load_files()}
    answers: dict[str, Any] = {
        "to_regclass": "schema_migrations",
        "FROM schema_migrations": [{"version": v, "sha256": sha} for v, sha in applied.items()],
        "count(*) FROM transactions": 501,
        "count(*) FROM notifications": 500,
        "TRUNCATE": "TRUNCATE TABLE",
        "DELETE FROM accounts": "DELETE 1",
        "INSERT INTO accounts": "INSERT 0 501",
    }
    answers.update(overrides)
    return ScriptedConn(answers)


def _super_conn(polls: list[tuple[int, int]] | None = None, **overrides: Any) -> ScriptedConn:
    remaining = list(polls if polls is not None else [(2, 2)])

    def poll(*_args: Any) -> dict[str, int]:
        caught_up, seen = remaining.pop(0) if len(remaining) > 1 else remaining[0]
        return {"caught_up": caught_up, "seen": seen}

    answers: dict[str, Any] = {
        "pg_is_in_recovery": False,
        "pg_current_wal_lsn": {"lsn": TARGET_LSN, "lsn_text": "0/3000060"},
        "pg_stat_replication": poll,
    }
    answers.update(overrides)
    return ScriptedConn(answers)


class FakeClock:
    def __init__(self) -> None:
        self.now = 100.0
        self.sleeps: list[float] = []

    def __call__(self) -> float:
        return self.now

    async def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


def _connector(superuser: ScriptedConn, owner: ScriptedConn) -> Any:
    calls: list[tuple[str, str]] = []

    async def connect(settings: ResetSettings, user: str, password: str, database: str) -> ScriptedConn:
        calls.append((user, database))
        return superuser if user == "postgres" else owner

    connect.calls = calls  # type: ignore[attr-defined]
    return connect


def _events(capsys: pytest.CaptureFixture[str]) -> list[dict[str, Any]]:
    return [json.loads(line) for line in capsys.readouterr().out.splitlines() if line.startswith("{")]


# ---- the reset transaction ----------------------------------------------------------------


async def test_reset_data_runs_in_one_transaction_in_order() -> None:
    conn = _owner_conn()
    counts = await reset.reset_data(conn)  # type: ignore[arg-type]
    assert counts == {
        "transactions_removed": 501, "notifications_removed": 500, "accounts_deleted": 1, "accounts_restored": 501,
    }
    assert conn.transactions == 1
    statements = [sql for sql, _ in conn.log]
    order = ["count(*) FROM transactions", "count(*) FROM notifications", "TRUNCATE notifications, transactions",
             "DELETE FROM accounts", "INSERT INTO accounts"]
    assert [next(i for i, s in enumerate(statements) if frag in s) for frag in order] == list(range(5))


async def test_reset_data_deletes_non_seed_rows_and_upserts_the_seed_with_a_guard() -> None:
    conn = _owner_conn()
    await reset.reset_data(conn)  # type: ignore[arg-type]
    rows = seed.build_rows()
    delete = next((sql, args) for sql, args in conn.log if "DELETE FROM accounts" in sql)
    assert "id <> ALL($1::uuid[])" in delete[0] and delete[1] == (rows.ids,)
    upsert = next((sql, args) for sql, args in conn.log if "INSERT INTO accounts" in sql)
    assert upsert[1] == (rows.ids, rows.owner_names, rows.balances, rows.created_at)
    # Without the guard a no-op reset would rewrite 1,000 rows and report them (brief Section 8, item 9).
    assert "ON CONFLICT (id) DO UPDATE" in upsert[0] and "IS DISTINCT FROM" in upsert[0]


async def test_a_second_reset_reports_zeros() -> None:
    conn = _owner_conn(**{
        "count(*) FROM transactions": 0, "count(*) FROM notifications": 0,
        "DELETE FROM accounts": "DELETE 0", "INSERT INTO accounts": "INSERT 0 0",
    })
    assert set((await reset.reset_data(conn)).values()) == {0}  # type: ignore[arg-type]


# ---- the replica wait ---------------------------------------------------------------------


async def test_wait_returns_once_the_expected_count_has_replayed() -> None:
    clock = FakeClock()
    conn = _super_conn(polls=[(0, 2), (1, 2), (2, 2)])
    result = await reset.wait_for_replicas(conn, expected=2, timeout_s=5, clock=clock, sleep=clock.sleep)  # type: ignore[arg-type]
    assert result == {"target_lsn": "0/3000060", "replicas_caught_up": 2, "replicas_seen": 2, "wait_ms": 500}
    assert clock.sleeps == [0.25, 0.25]
    polls = [args for sql, args in conn.log if "pg_stat_replication" in sql]
    # The LSN goes back to the server as asyncpg returned it: the comparison stays in SQL.
    assert polls == [(TARGET_LSN,)] * 3
    poll_sql = next(sql for sql, _ in conn.log if "pg_stat_replication" in sql)
    assert "state = 'streaming'" in poll_sql and "replay_lsn >= $1::pg_lsn" in poll_sql


async def test_wait_with_zero_expected_returns_after_one_poll() -> None:
    clock = FakeClock()
    conn = _super_conn(polls=[(0, 0)])
    result = await reset.wait_for_replicas(conn, expected=0, timeout_s=5, clock=clock, sleep=clock.sleep)  # type: ignore[arg-type]
    assert (result["replicas_caught_up"], result["replicas_seen"], clock.sleeps) == (0, 0, [])


async def test_wait_times_out_when_a_replica_is_missing() -> None:
    # A stopped replica is absent from pg_stat_replication: compare with the expected count (Section 8, item 10).
    clock = FakeClock()
    conn = _super_conn(polls=[(1, 1)])
    with pytest.raises(reset.ReplicaWaitTimeout) as caught:
        await reset.wait_for_replicas(conn, expected=2, timeout_s=5, clock=clock, sleep=clock.sleep)  # type: ignore[arg-type]
    assert (caught.value.caught_up, caught.value.seen) == (1, 1)
    assert clock.now - 100.0 == pytest.approx(5.0)


# ---- the whole run and its events ---------------------------------------------------------


async def test_run_emits_reset_completed(capsys: pytest.CaptureFixture[str]) -> None:
    superuser, owner = _super_conn(), _owner_conn()
    connect = _connector(superuser, owner)
    clock = FakeClock()
    await reset.run(SETTINGS, connect=connect, clock=clock, sleep=clock.sleep)
    assert connect.calls == [("postgres", "postgres"), ("wallet_owner", "wallet")]
    (event,) = [e for e in _events(capsys) if e["event_type"].startswith("reset.")]
    assert event["event_type"] == "reset.completed"
    assert event["attrs"] == {
        "transactions_removed": 501, "notifications_removed": 500, "accounts_deleted": 1, "accounts_restored": 501,
        "replicas_expected": 2, "replicas_caught_up": 2, "replicas_seen": 2, "target_lsn": "0/3000060", "wait_ms": 0,
    }
    assert superuser.closed and owner.closed
    # The WAL position is read after the commit, on the superuser connection.
    assert any("pg_current_wal_lsn" in sql for sql, _ in superuser.log)


async def _failed_run(capsys: pytest.CaptureFixture[str], superuser: ScriptedConn, owner: ScriptedConn) -> dict[str, Any]:
    clock = FakeClock()
    with pytest.raises(Exception):  # noqa: B017, PT011  # the CLI turns any failure into exit 1
        await reset.run(SETTINGS, connect=_connector(superuser, owner), clock=clock, sleep=clock.sleep)
    (event,) = [e for e in _events(capsys) if e["event_type"].startswith("reset.")]
    assert event["event_type"] == "reset.failed"
    assert superuser.closed and (owner.closed or not owner.log)
    return event["attrs"]


async def test_run_refuses_a_replica(capsys: pytest.CaptureFixture[str]) -> None:
    owner = _owner_conn()
    attrs = await _failed_run(capsys, _super_conn(pg_is_in_recovery=True), owner)
    assert attrs["step"] == "check_primary"
    assert not owner.log


async def test_run_refuses_pending_migrations(capsys: pytest.CaptureFixture[str]) -> None:
    first = migrate.load_files()[0]
    owner = _owner_conn(**{"FROM schema_migrations": [{"version": first.version, "sha256": first.sha256}]})
    attrs = await _failed_run(capsys, _super_conn(), owner)
    assert attrs["step"] == "check_schema"
    assert not any("TRUNCATE" in sql for sql, _ in owner.log)


async def test_run_refuses_a_database_without_migrations(capsys: pytest.CaptureFixture[str]) -> None:
    attrs = await _failed_run(capsys, _super_conn(), _owner_conn(to_regclass=None))
    assert attrs["step"] == "check_schema"


async def test_run_reports_the_sqlstate_of_a_failed_reset(capsys: pytest.CaptureFixture[str]) -> None:
    class Locked(Exception):
        sqlstate = "55P03"

    attrs = await _failed_run(capsys, _super_conn(), _owner_conn(TRUNCATE=Locked()))
    assert attrs == {"step": "reset", "exception": "Locked", "sqlstate": "55P03"}


async def test_run_reports_replica_counts_on_timeout(capsys: pytest.CaptureFixture[str]) -> None:
    attrs = await _failed_run(capsys, _super_conn(polls=[(1, 1)]), _owner_conn())
    assert attrs == {
        "step": "replicas", "exception": "ReplicaWaitTimeout", "sqlstate": None,
        "replicas_expected": 2, "replicas_caught_up": 1, "replicas_seen": 1,
    }


async def test_failure_events_never_carry_a_password(capsys: pytest.CaptureFixture[str]) -> None:
    clock = FakeClock()
    with pytest.raises(reset.ResetError):
        await reset.run(SETTINGS, connect=_connector(_super_conn(pg_is_in_recovery=True), _owner_conn()),
                        clock=clock, sleep=clock.sleep)
    out = capsys.readouterr().out
    assert "su-secret" not in out and "owner-secret" not in out
