"""Numbered SQL migrations, applied once each and recorded in schema_migrations (D115, brief B2, item 4)."""

import hashlib
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Final

import asyncpg

from wallet_services.cli import MIGRATIONS_DIR

# Fixed key so two db-init runs never apply the same migration at once.
ADVISORY_LOCK_KEY: Final = 0x77616C6C6574  # "wallet"
_FILE_RE: Final = re.compile(r"^(?P<version>[0-9]{3})_(?P<name>[a-z0-9_]+)\.sql$")

_CREATE_TABLE: Final = """
CREATE TABLE schema_migrations (
  version     int PRIMARY KEY,
  name        text NOT NULL,
  sha256      text NOT NULL,
  applied_at  timestamptz NOT NULL DEFAULT now()
)
"""


class MigrationError(Exception):
    """The recorded migrations and the files on disk disagree."""


@dataclass(frozen=True)
class MigrationFile:
    version: int
    name: str
    sha256: str
    sql: str

    @classmethod
    def load(cls, path: Path) -> "MigrationFile":
        match = _FILE_RE.fullmatch(path.name)
        if match is None:
            raise MigrationError(f"not a migration file name: {path.name}")
        raw = path.read_bytes()
        return cls(int(match["version"]), match["name"], hashlib.sha256(raw).hexdigest(), raw.decode("utf-8"))


def load_files(directory: Path = MIGRATIONS_DIR) -> list[MigrationFile]:
    return sorted(
        (MigrationFile.load(p) for p in directory.iterdir() if _FILE_RE.fullmatch(p.name)),
        key=lambda f: f.version,
    )


def plan(files: Iterable[MigrationFile], recorded: Mapping[int, str]) -> list[MigrationFile]:
    """The files still to apply, in order. Raises if an applied migration was edited or removed."""
    by_version: dict[int, MigrationFile] = {}
    for file in files:
        if file.version in by_version:
            raise MigrationError(f"two migration files share version {file.version:03d}")
        by_version[file.version] = file
    for version, sha in recorded.items():
        file = by_version.get(version)
        if file is None:
            raise MigrationError(f"migration {version:03d} is recorded but its file is missing")
        if file.sha256 != sha:
            raise MigrationError(f"migration {version:03d} was edited after it was applied")
    return [by_version[v] for v in sorted(by_version) if v not in recorded]


async def _recorded(conn: asyncpg.Connection) -> dict[int, str]:
    rows = await conn.fetch("SELECT version, sha256 FROM schema_migrations")
    return {row["version"]: row["sha256"] for row in rows}


async def apply_migrations(conn: asyncpg.Connection) -> int:
    """Create schema_migrations if missing and apply pending files. Returns the number applied."""
    if await conn.fetchval("SELECT to_regclass('public.schema_migrations')") is None:
        await conn.execute(_CREATE_TABLE)
    applied = 0
    for file in plan(load_files(), await _recorded(conn)):
        async with conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock($1)", ADVISORY_LOCK_KEY)
            # Re-check under the lock: a concurrent db-init may have applied it meanwhile.
            if file.version in await _recorded(conn):
                continue
            await conn.execute(file.sql)
            await conn.execute(
                "INSERT INTO schema_migrations (version, name, sha256) VALUES ($1, $2, $3)",
                file.version, file.name, file.sha256,
            )
        applied += 1
    return applied
