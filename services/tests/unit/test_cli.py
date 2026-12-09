import json
from pathlib import Path

import pytest

from wallet_services import cli


def _write(path: Path, name: str) -> None:
    (path / name).write_text("SELECT 1;\n", encoding="utf-8")


def test_self_check_passes_with_good_environment(tmp_path: Path) -> None:
    _write(tmp_path, "001_core.sql")
    ok, report = cli.run_self_check(migrations_dir=tmp_path)
    assert ok is True
    assert report["python"].startswith("3.13")
    assert report["wallet_contract"] == "0.5.0"
    assert report["uvloop_importable"] is False
    assert report["migrations"] == ["001_core.sql"]
    assert report["machine"]
    assert report["ok"] is True


def test_self_check_fails_without_migrations(tmp_path: Path) -> None:
    _write(tmp_path, "notes.sql")  # does not match NNN_name.sql
    ok, report = cli.run_self_check(migrations_dir=tmp_path)
    assert ok is False
    assert report["migrations"] == []
    assert "migrations" in report["failed"]


def test_self_check_fails_when_uvloop_is_importable(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _write(tmp_path, "001_core.sql")
    monkeypatch.setattr(cli, "_module_importable", lambda name: name == "uvloop")
    ok, report = cli.run_self_check(migrations_dir=tmp_path)
    assert ok is False
    assert report["failed"] == ["uvloop"]


def test_self_check_fails_on_wrong_python(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _write(tmp_path, "001_core.sql")
    monkeypatch.setattr(cli, "_python_version", lambda: "3.14.0")
    ok, report = cli.run_self_check(migrations_dir=tmp_path)
    assert ok is False
    assert report["failed"] == ["python"]


def test_self_check_fails_on_wrong_contract(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _write(tmp_path, "001_core.sql")
    monkeypatch.setattr(cli, "_contract_version", lambda: "0.2.0")
    ok, report = cli.run_self_check(migrations_dir=tmp_path)
    assert ok is False
    assert report["failed"] == ["wallet_contract"]


def test_self_check_command_prints_one_json_line(capsys: pytest.CaptureFixture[str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _write(tmp_path, "001_core.sql")
    monkeypatch.setattr(cli, "MIGRATIONS_DIR", tmp_path)
    assert cli.main(["self-check"]) == 0
    lines = capsys.readouterr().out.splitlines()
    assert len(lines) == 1
    assert json.loads(lines[0])["ok"] is True


def test_self_check_command_exits_non_zero_on_failure(capsys: pytest.CaptureFixture[str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cli, "MIGRATIONS_DIR", tmp_path)  # empty
    assert cli.main(["self-check"]) == 1
    assert json.loads(capsys.readouterr().out)["ok"] is False


def test_packaged_migrations_dir_is_inside_the_package() -> None:
    assert cli.MIGRATIONS_DIR.name == "migrations"
    assert cli.MIGRATIONS_DIR.parent.name == "wallet_services"


def test_every_service_command_is_in_the_dispatch_table() -> None:
    assert set(cli.SERVICES) == {"account", "transaction", "query", "notification"}
    assert not hasattr(cli, "STEP_6_COMMANDS")


@pytest.mark.parametrize("argv", [[], ["nope"]])
def test_unknown_or_missing_command_exits_2(argv: list[str], capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main(argv) == 2
    assert "usage" in capsys.readouterr().err.lower()


SERVICE_ENV = {"WALLET_POOL_HOST": "localhost", "WALLET_POOL_PORT": "6432", "WALLET_WRITER_PASSWORD": "pw-secret"}


@pytest.mark.parametrize(
    ("command", "default_extra"),
    [("account", {}), ("transaction", {"WALLET_ACCOUNT_URL": "http://localhost:8001", "WALLET_NOTIFICATION_URL": "http://localhost:8004"}), ("notification", {}),
     ("query", {"WALLET_READER_PASSWORD": "reader-secret"})],
)
def test_service_commands_start_uvicorn_with_explicit_settings(
    command: str, default_extra: dict[str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    for key, value in {**SERVICE_ENV, **default_extra, "WALLET_PORT": "8002"}.items():
        monkeypatch.setenv(key, value)
    calls: list[dict[str, object]] = []
    monkeypatch.setattr(cli.uvicorn, "run", lambda app, **kwargs: calls.append(kwargs))
    assert cli.main([command]) == 0
    assert calls == [
        {"host": "0.0.0.0", "port": 8002, "loop": "asyncio", "http": "h11", "workers": 1, "access_log": False, "lifespan": "on"}
    ]


def test_transaction_command_refuses_a_missing_account_url(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    for key, value in SERVICE_ENV.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("WALLET_ACCOUNT_URL", raising=False)
    monkeypatch.setattr(cli.uvicorn, "run", lambda *_a, **_k: pytest.fail("must not start"))
    assert cli.main(["transaction"]) == 1
    err = capsys.readouterr().err
    assert "WALLET_ACCOUNT_URL" in err and "pw-secret" not in err


@pytest.mark.parametrize(
    ("command", "extra"),
    [("account", {}), ("transaction", {"WALLET_ACCOUNT_URL": "http://localhost:8001", "WALLET_NOTIFICATION_URL": "http://localhost:8004"}), ("notification", {})],
)
def test_writer_commands_refuse_a_missing_writer_password(
    command: str, extra: dict[str, str], monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    for key, value in {"WALLET_POOL_HOST": "localhost", "WALLET_POOL_PORT": "6432", **extra}.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("WALLET_WRITER_PASSWORD", raising=False)
    monkeypatch.setattr(cli.uvicorn, "run", lambda *_a, **_k: pytest.fail("must not start"))
    assert cli.main([command]) == 1
    assert "WALLET_WRITER_PASSWORD" in capsys.readouterr().err


def test_dispatch_table_lists_each_command_and_what_it_requires() -> None:
    assert cli.SERVICES["account"].requires == ("WALLET_WRITER_PASSWORD",)
    assert set(cli.SERVICES["transaction"].requires) >= {"WALLET_WRITER_PASSWORD", "WALLET_ACCOUNT_URL"}
    assert all(spec.module.startswith("wallet_services.") for spec in cli.SERVICES.values())

RESET_ENV = {
    "WALLET_INIT_HOST": "localhost",
    "WALLET_INIT_PORT": "5000",
    "WALLET_SUPERUSER_PASSWORD": "su-secret",
    "WALLET_OWNER_PASSWORD": "owner-secret",
    "WALLET_RESET_REPLICAS": "2",
}


def test_usage_lists_db_reset(capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main([]) == 2
    assert "db-reset" in capsys.readouterr().err


def test_db_reset_refuses_without_the_replica_count(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    for key, value in RESET_ENV.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("WALLET_RESET_REPLICAS")
    from wallet_services.dbinit import reset

    monkeypatch.setattr(reset, "run", lambda *_a, **_k: pytest.fail("must not run"))
    assert cli.main(["db-reset"]) == 1
    captured = capsys.readouterr()
    assert "WALLET_RESET_REPLICAS" in captured.err
    (event,) = [json.loads(line) for line in captured.out.splitlines() if line.startswith("{")]
    assert (event["event_type"], event["service"], event["attrs"]["step"]) == ("reset.failed", "db-reset", "settings")
    assert "secret" not in captured.out + captured.err


@pytest.mark.parametrize(("outcome", "code"), [(None, 0), (RuntimeError("boom"), 1)])
def test_db_reset_exit_code_follows_the_run(
    outcome: BaseException | None, code: int, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    for key, value in RESET_ENV.items():
        monkeypatch.setenv(key, value)
    from wallet_services.dbinit import reset

    seen: list[object] = []

    async def fake_run(settings: object) -> dict[str, int]:
        seen.append(settings)
        if outcome is not None:
            raise outcome
        return {}

    monkeypatch.setattr(reset, "run", fake_run)
    assert cli.main(["db-reset"]) == code
    assert len(seen) == 1 and getattr(seen[0], "replicas") == 2
    assert "secret" not in capsys.readouterr().err


def test_query_starts_without_the_writer_password(monkeypatch: pytest.MonkeyPatch) -> None:
    # Least privilege (CC-106, item 1): the Query Service never sees the writer password.
    monkeypatch.setenv("WALLET_POOL_HOST", "localhost")
    monkeypatch.setenv("WALLET_POOL_PORT", "6432")
    monkeypatch.setenv("WALLET_READER_PASSWORD", "reader-secret")
    monkeypatch.delenv("WALLET_WRITER_PASSWORD", raising=False)
    apps: list[object] = []
    monkeypatch.setattr(cli.uvicorn, "run", lambda app, **_kwargs: apps.append(app))
    assert cli.main(["query"]) == 0
    assert len(apps) == 1
    assert cli.SERVICES["query"].requires == ("WALLET_READER_PASSWORD",)


def test_query_refuses_without_the_reader_password(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("WALLET_POOL_HOST", "localhost")
    monkeypatch.setenv("WALLET_POOL_PORT", "6432")
    monkeypatch.setenv("WALLET_WRITER_PASSWORD", "writer-secret")
    monkeypatch.delenv("WALLET_READER_PASSWORD", raising=False)
    monkeypatch.setattr(cli.uvicorn, "run", lambda *_a, **_k: pytest.fail("must not start"))
    assert cli.main(["query"]) == 1
    err = capsys.readouterr().err
    assert "WALLET_READER_PASSWORD" in err and "secret" not in err


def test_transaction_refuses_without_the_notification_url(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    for key, value in {**SERVICE_ENV, "WALLET_ACCOUNT_URL": "http://localhost:8001"}.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("WALLET_NOTIFICATION_URL", raising=False)
    monkeypatch.setattr(cli.uvicorn, "run", lambda *_a, **_k: pytest.fail("must not start"))
    assert cli.main(["transaction"]) == 1
    err = capsys.readouterr().err
    assert "WALLET_NOTIFICATION_URL" in err and "pw-secret" not in err


def test_self_check_reports_that_all_four_app_factories_import(tmp_path: Path) -> None:
    _write(tmp_path, "001_core.sql")
    ok, report = cli.run_self_check(migrations_dir=tmp_path)
    assert report["apps"] == {"account": True, "transaction": True, "query": True, "notification": True}
    assert "apps" not in report["failed"]


def test_self_check_fails_when_an_app_factory_does_not_import(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _write(tmp_path, "001_core.sql")
    real = cli.importlib.import_module

    def broken(name: str) -> object:
        if name == "wallet_services.query.app":
            raise ImportError("simulated")
        return real(name)

    monkeypatch.setattr(cli.importlib, "import_module", broken)
    ok, report = cli.run_self_check(migrations_dir=tmp_path)
    assert not ok and "apps" in report["failed"]
    assert report["apps"]["query"] is False and report["apps"]["account"] is True


def test_self_check_lists_both_packaged_migrations() -> None:
    _ok, report = cli.run_self_check()
    assert report["migrations"] == ["001_core.sql", "002_notifications_and_indexes.sql"]
