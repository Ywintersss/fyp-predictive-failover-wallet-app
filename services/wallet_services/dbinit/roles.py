"""Roles, passwords, role settings and the wallet database (D114, D115, brief B2, items 2 and 3).

Every step reads the current state first and writes only when it differs.
Role names are module constants; nothing user-supplied is ever placed in SQL text.
"""

from typing import Final

import asyncpg

from wallet_services.dbinit import scram
from wallet_services.settings import DATABASE, OWNER_ROLE, READER_ROLE, ROLES, WRITER_ROLE

STATEMENT_TIMEOUT: Final = "3s"
TIMEOUT_ROLES: Final = (WRITER_ROLE, READER_ROLE)


def _ident(role: str) -> str:
    # Critical: only the three known role names may reach SQL text.
    if role not in ROLES:
        raise ValueError("unknown role")
    return role


async def ensure_role(conn: asyncpg.Connection, role: str) -> bool:
    """Create the role if missing. Returns True when it was created."""
    if await conn.fetchval("SELECT 1 FROM pg_roles WHERE rolname = $1", role):
        return False
    await conn.execute(f"CREATE ROLE {_ident(role)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE")
    return True


async def ensure_password(conn: asyncpg.Connection, role: str, password: str) -> bool:
    """Make the stored SCRAM verifier match `password`. Returns True when it was rewritten."""
    stored = await conn.fetchval("SELECT rolpassword FROM pg_authid WHERE rolname = $1", role)
    if scram.verifier_matches(stored, password):
        return False
    verifier = scram.new_verifier(password)
    # The verifier is the only value placed in the SQL text; its shape is checked first.
    if not scram.is_valid_verifier(verifier):
        raise ValueError("generated verifier failed the shape check")
    await conn.execute(f"ALTER ROLE {_ident(role)} PASSWORD '{verifier}'")
    return True


async def ensure_statement_timeout(conn: asyncpg.Connection, role: str) -> bool:
    """Set statement_timeout = 3s on the role (all databases). Returns True when it was changed."""
    config = await conn.fetchval(
        """SELECT s.setconfig FROM pg_db_role_setting s JOIN pg_roles r ON r.oid = s.setrole
           WHERE r.rolname = $1 AND s.setdatabase = 0""",
        role,
    )
    if config is not None and f"statement_timeout={STATEMENT_TIMEOUT}" in config:
        return False
    await conn.execute(f"ALTER ROLE {_ident(role)} SET statement_timeout = '{STATEMENT_TIMEOUT}'")
    return True


async def ensure_database(conn: asyncpg.Connection) -> tuple[bool, int]:
    """Create `wallet` if missing, then fix its owner and CONNECT privileges.

    Returns (created, number of owner or ACL fixes).
    """
    created = False
    if not await conn.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", DATABASE):
        # CREATE DATABASE cannot run inside a transaction block; asyncpg runs this outside one.
        await conn.execute(f"CREATE DATABASE {DATABASE} OWNER {OWNER_ROLE}")
        created = True
    fixes = 0
    owner = await conn.fetchval("SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = $1", DATABASE)
    if owner != OWNER_ROLE:
        await conn.execute(f"ALTER DATABASE {DATABASE} OWNER TO {OWNER_ROLE}")
        fixes += 1
    # Effective CONNECT grantees, reading the default ACL when datacl is NULL. Grantee 0 is PUBLIC.
    rows = await conn.fetch(
        """SELECT a.grantee FROM pg_database d,
                  aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) AS a
           WHERE d.datname = $1 AND a.privilege_type = 'CONNECT'""",
        DATABASE,
    )
    grantees = {row["grantee"] for row in rows}
    if 0 in grantees:
        await conn.execute(f"REVOKE CONNECT ON DATABASE {DATABASE} FROM PUBLIC")
        fixes += 1
    role_oids = {
        row["rolname"]: row["oid"]
        for row in await conn.fetch("SELECT rolname, oid FROM pg_roles WHERE rolname = ANY($1::text[])", list(ROLES))
    }
    for role in ROLES:
        if role_oids[role] not in grantees:
            await conn.execute(f"GRANT CONNECT ON DATABASE {DATABASE} TO {_ident(role)}")
            fixes += 1
    return created, fixes
