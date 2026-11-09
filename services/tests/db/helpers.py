"""Helpers for the opt-in database tests. Credentials come only from the environment."""

import json
import os
import subprocess
import sys
import time
from typing import Any

import asyncpg

CONNECT = {"timeout": 2, "statement_cache_size": 0}


def env(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"database tests need {name}; source ~/.fyp-wallet-dev.env first")
    return value


async def connect_init(user: str, password_var: str, database: str) -> asyncpg.Connection:
    """A direct connection through HAProxy's write port."""
    return await asyncpg.connect(
        host=env("WALLET_INIT_HOST"), port=int(env("WALLET_INIT_PORT")), user=user,
        password=env(password_var), database=database, **CONNECT,
    )


async def connect_pool(user: str, password_var: str, database: str) -> asyncpg.Connection:
    """A connection through PgBouncer."""
    return await asyncpg.connect(
        host=env("WALLET_POOL_HOST"), port=int(env("WALLET_POOL_PORT")), user=user,
        password=env(password_var), database=database, **CONNECT,
    )


def run_db_init() -> tuple[int, list[dict[str, Any]]]:
    """Run `wallet-services db-init` as a subprocess; return the exit code and its event lines."""
    done = subprocess.run(
        [sys.executable, "-m", "wallet_services.cli", "db-init"],
        capture_output=True, text=True, timeout=120, check=False,
    )
    lines = [json.loads(line) for line in done.stdout.splitlines() if line.startswith("{")]
    if done.returncode != 0:
        # The event lines carry the step, class and SQLSTATE; stderr never holds a secret.
        print(done.stdout, done.stderr, sep="\n")
    return done.returncode, lines


def run_db_reset(**overrides: str) -> tuple[int, list[dict[str, Any]], float]:
    """Run `wallet-services db-reset`; return the exit code, its event lines and the wall time in seconds."""
    started = time.monotonic()
    done = subprocess.run(
        [sys.executable, "-m", "wallet_services.cli", "db-reset"],
        capture_output=True, text=True, timeout=120, check=False, env={**os.environ, **overrides},
    )
    elapsed = time.monotonic() - started
    lines = [json.loads(line) for line in done.stdout.splitlines() if line.startswith("{")]
    print(done.stdout, done.stderr, sep="\n")
    return done.returncode, lines, elapsed


async def snapshot() -> dict[str, Any]:
    """The state db-init controls, read as postgres (brief B4, item 1). Never the verifiers themselves."""
    conn = await connect_init("postgres", "WALLET_SUPERUSER_PASSWORD", "postgres")
    try:
        roles = await conn.fetch(
            """SELECT rolname, encode(sha256(convert_to(coalesce(rolpassword, ''), 'UTF8')), 'hex') AS pw_sha,
                      rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls
               FROM pg_authid WHERE rolname = ANY($1::text[]) ORDER BY rolname""",
            ["wallet_owner", "wallet_writer", "wallet_reader"],
        )
        settings = await conn.fetch(
            """SELECT r.rolname, s.setdatabase, s.setconfig FROM pg_db_role_setting s
               JOIN pg_roles r ON r.oid = s.setrole WHERE r.rolname LIKE 'wallet\\_%' ORDER BY 1, 2"""
        )
        database = await conn.fetchrow(
            "SELECT pg_get_userbyid(datdba) AS owner, datacl::text AS acl FROM pg_database WHERE datname = 'wallet'"
        )
    finally:
        await conn.close()
    conn = await connect_init("postgres", "WALLET_SUPERUSER_PASSWORD", "wallet")
    try:
        tables = await conn.fetch(
            "SELECT relname, relacl::text AS acl FROM pg_class WHERE relname = ANY($1::text[]) AND relkind = 'r' ORDER BY 1",
            ["accounts", "transactions", "notifications", "schema_migrations"],
        )
        migrations = await conn.fetch("SELECT version, name, sha256, applied_at FROM schema_migrations ORDER BY version")
        accounts = await conn.fetchrow(
            """SELECT count(*) AS n, sum(balance)::text AS total, max(updated_at) AS max_updated,
                      md5(string_agg(a::text, ',' ORDER BY id)) AS digest FROM accounts a"""
        )
        transactions = await conn.fetchval("SELECT count(*) FROM transactions")
    finally:
        await conn.close()
    return {
        "roles": [dict(r) for r in roles],
        "role_settings": [dict(r) for r in settings],
        "database": dict(database) if database else None,
        "tables": [dict(r) for r in tables],
        "migrations": [dict(r) for r in migrations],
        "accounts": dict(accounts) if accounts else None,
        "transactions": transactions,
    }
