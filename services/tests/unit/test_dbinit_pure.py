import hashlib
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from wallet_contract.seed import seed_account_id

from wallet_services.dbinit import migrate, seed


def test_seed_rows_names_ids_and_times() -> None:
    rows = seed.build_rows()
    assert len(rows.ids) == 1000
    assert rows.ids[0] == seed_account_id(1) and rows.ids[-1] == seed_account_id(1000)
    assert rows.owner_names[:6] == ["Aisyah Rahman", "Daniel Tan", "Mei Ling Wong", "Ravi Kumar", "Nur Hana", "Seed account 0006"]
    assert rows.owner_names[-1] == "Seed account 1000"
    base = datetime(2026, 1, 1, tzinfo=UTC)
    assert rows.created_at[0] == base + timedelta(seconds=1)
    assert rows.created_at[999] == base + timedelta(seconds=1000)
    assert rows.created_at == rows.updated_at
    assert set(rows.balances) == {Decimal("10000.0000")}


def _sql(tmp_path: Path, name: str, body: str = "SELECT 1;\n") -> migrate.MigrationFile:
    (tmp_path / name).write_text(body, encoding="utf-8", newline="\n")
    return migrate.MigrationFile.load(tmp_path / name)


def test_migration_file_parses_version_name_and_hash(tmp_path: Path) -> None:
    file = _sql(tmp_path, "007_add_things.sql", "CREATE TABLE x ();\n")
    assert (file.version, file.name) == (7, "add_things")
    assert file.sha256 == hashlib.sha256(b"CREATE TABLE x ();\n").hexdigest()


def test_plan_returns_unrecorded_files_in_order(tmp_path: Path) -> None:
    files = [_sql(tmp_path, "002_b.sql"), _sql(tmp_path, "001_a.sql"), _sql(tmp_path, "003_c.sql")]
    recorded = {1: files[1].sha256}
    assert [f.version for f in migrate.plan(files, recorded)] == [2, 3]


def test_plan_refuses_an_edited_migration(tmp_path: Path) -> None:
    file = _sql(tmp_path, "001_a.sql")
    with pytest.raises(migrate.MigrationError, match="001"):
        migrate.plan([file], {1: "0" * 64})


def test_plan_refuses_a_recorded_migration_with_no_file(tmp_path: Path) -> None:
    with pytest.raises(migrate.MigrationError, match="002"):
        migrate.plan([_sql(tmp_path, "001_a.sql")], {1: _sql(tmp_path, "001_a.sql").sha256, 2: "f" * 64})


def test_plan_refuses_duplicate_versions(tmp_path: Path) -> None:
    with pytest.raises(migrate.MigrationError, match="001"):
        migrate.plan([_sql(tmp_path, "001_a.sql"), _sql(tmp_path, "001_b.sql")], {})


def test_packaged_migrations_load() -> None:
    files = migrate.load_files()
    assert [(f.version, f.name) for f in files] == [(1, "core"), (2, "notifications_and_indexes")]


def test_migration_002_never_builds_an_index_concurrently() -> None:
    # Migrations run inside a transaction, where CREATE INDEX CONCURRENTLY fails (brief 4.1, item 3).
    raw = next(f.sql for f in migrate.load_files() if f.version == 2)
    sql = "\n".join(line.split("--", 1)[0] for line in raw.splitlines())
    assert "CREATE INDEX" in sql.upper()
    assert "CONCURRENTLY" not in sql.upper()
    assert "GRANT DELETE" not in sql.upper() and "DELETE ON" not in sql.upper()
