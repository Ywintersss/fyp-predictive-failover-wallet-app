"""`wallet-services db-init`: roles, database, migrations and seed, idempotent (D115, brief B2).

Connects through HAProxy's write port (never PgBouncer), first as the superuser,
then as wallet_owner. A second run issues no DDL, no DCL and no row writes.
"""

from typing import Final

import asyncpg

from wallet_services.dbinit import migrate, roles, seed
from wallet_services.events import emit
from wallet_services.settings import DATABASE, OWNER_ROLE, ROLES, SUPERUSER, InitSettings

CONNECT_TIMEOUT_S: Final = 2


class InitError(Exception):
    """db-init refused to continue (for example, the port is not the write port)."""


async def _connect(settings: InitSettings, user: str, password: str, database: str) -> asyncpg.Connection:
    return await asyncpg.connect(
        host=settings.host,
        port=settings.port,
        user=user,
        password=password,
        database=database,
        timeout=CONNECT_TIMEOUT_S,
        statement_cache_size=0,
    )


async def run(settings: InitSettings) -> dict[str, int]:
    """Run every step in order. Returns the counts reported in `init.completed`."""
    counts = dict.fromkeys(
        ("roles_created", "passwords_set", "settings_changed", "database_created", "database_fixes",
         "migrations_applied", "accounts_inserted"),
        0,
    )
    step = "connect_superuser"
    try:
        conn = await _connect(settings, SUPERUSER, settings.superuser_password, "postgres")
        try:
            step = "check_primary"
            if await conn.fetchval("SELECT pg_is_in_recovery()"):
                raise InitError("the init port reaches a replica, not the write port")
            for role in ROLES:
                step = f"role:{role}"
                counts["roles_created"] += await roles.ensure_role(conn, role)
                counts["passwords_set"] += await roles.ensure_password(conn, role, settings.passwords[role])
                if role in roles.TIMEOUT_ROLES:
                    counts["settings_changed"] += await roles.ensure_statement_timeout(conn, role)
            step = "database"
            created, fixes = await roles.ensure_database(conn)
            counts["database_created"] += created
            counts["database_fixes"] += fixes
        finally:
            await conn.close()

        step = "connect_owner"
        conn = await _connect(settings, OWNER_ROLE, settings.passwords[OWNER_ROLE], DATABASE)
        try:
            step = "migrations"
            counts["migrations_applied"] = await migrate.apply_migrations(conn)
            step = "seed"
            counts["accounts_inserted"] = await seed.seed_accounts(conn)
        finally:
            await conn.close()
    except Exception as exc:
        # Only the step, the class and the SQLSTATE: messages can echo connection details.
        emit("init.failed", step=step, exception=type(exc).__name__, sqlstate=getattr(exc, "sqlstate", None))
        raise
    emit("init.completed", **counts)
    return counts
