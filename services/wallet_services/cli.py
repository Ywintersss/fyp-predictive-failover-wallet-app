"""Entry point `wallet-services <command>`. The image's ENTRYPOINT; the command picks what runs (D121)."""

import importlib
import importlib.metadata
import importlib.util
import json
import platform
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

import uvicorn

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"
MIGRATION_FILE_RE = re.compile(r"^[0-9]{3}_[a-z0-9_]+\.sql$")

USAGE = "usage: wallet-services {account|transaction|query|notification|db-init|db-reset|self-check}"


@dataclass(frozen=True)
class ServiceSpec:
    """One served command: the module holding its `create_app`, and the variables it cannot start without."""

    module: str
    requires: tuple[str, ...]


# Least privilege: each service requires only the credentials and URLs it uses (CC-106, item 1).
SERVICES: Final = {
    "account": ServiceSpec("wallet_services.account.app", ("WALLET_WRITER_PASSWORD",)),
    "transaction": ServiceSpec(
        "wallet_services.transaction.app", ("WALLET_WRITER_PASSWORD", "WALLET_ACCOUNT_URL", "WALLET_NOTIFICATION_URL")
    ),
    "query": ServiceSpec("wallet_services.query.app", ("WALLET_READER_PASSWORD",)),
    "notification": ServiceSpec("wallet_services.notification.app", ("WALLET_WRITER_PASSWORD",)),
}


def _python_version() -> str:
    return platform.python_version()


def _contract_version() -> str:
    return importlib.metadata.version("wallet-contract")


def _module_importable(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def migration_files(directory: Path) -> list[str]:
    """Names of the numbered migration files in `directory`, in apply order."""
    if not directory.is_dir():
        return []
    return sorted(p.name for p in directory.iterdir() if p.is_file() and MIGRATION_FILE_RE.fullmatch(p.name))


def _app_factory_imports(module: str) -> bool:
    """True when `module` imports and has a callable `create_app`. Builds no app (that needs settings)."""
    try:
        return callable(getattr(importlib.import_module(module), "create_app", None))
    except Exception:  # noqa: BLE001  # reported as false; self-check never raises
        return False


def run_self_check(migrations_dir: Path | None = None) -> tuple[bool, dict[str, Any]]:
    """Check the image's runtime: Python 3.13, contract 0.4.0, no uvloop, migrations shipped, all four apps import."""
    migrations = migration_files(migrations_dir if migrations_dir is not None else MIGRATIONS_DIR)
    report: dict[str, Any] = {
        "python": _python_version(),
        "wallet_contract": _contract_version(),
        "uvloop_importable": _module_importable("uvloop"),
        "migrations": migrations,
        "apps": {name: _app_factory_imports(spec.module) for name, spec in SERVICES.items()},
        "machine": platform.machine(),
    }
    failed = []
    if not report["python"].startswith("3.13"):
        failed.append("python")
    if report["wallet_contract"] != "0.4.0":
        failed.append("wallet_contract")
    if report["uvloop_importable"]:
        failed.append("uvloop")
    if not migrations:
        failed.append("migrations")
    if not all(report["apps"].values()):
        failed.append("apps")
    report["failed"] = failed
    report["ok"] = not failed
    return not failed, report


def _self_check() -> int:
    ok, report = run_self_check(MIGRATIONS_DIR)
    print(json.dumps(report, sort_keys=True))
    return 0 if ok else 1


def _db_init() -> int:
    # Imported here: dbinit imports MIGRATIONS_DIR from this module.
    import asyncio

    from wallet_services import dbinit, events
    from wallet_services.settings import SettingsError, load_init_settings

    events.set_service("db-init")
    try:
        settings = load_init_settings()
    except SettingsError as exc:
        events.emit("init.failed", step="settings", exception=type(exc).__name__, sqlstate=None)
        print(f"db-init: {exc}", file=sys.stderr)
        return 1
    try:
        asyncio.run(dbinit.run(settings))
    except Exception as exc:  # noqa: BLE001  # init.failed was already emitted with the details
        print(f"db-init failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    return 0


def _db_reset() -> int:
    import asyncio

    from wallet_services import events
    from wallet_services.dbinit import reset
    from wallet_services.settings import SettingsError, load_reset_settings

    events.set_service("db-reset")
    try:
        settings = load_reset_settings()
    except SettingsError as exc:
        events.emit("reset.failed", step="settings", exception=type(exc).__name__, sqlstate=None)
        print(f"db-reset: {exc}", file=sys.stderr)
        return 1
    try:
        asyncio.run(reset.run(settings))
    except Exception as exc:  # noqa: BLE001  # reset.failed was already emitted with the details
        print(f"db-reset failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    return 0


def _serve(command: str) -> int:
    """Start one service under uvicorn with every setting written out (brief rule 9, C1, item 10)."""
    from wallet_services.settings import SettingsError, load_service_settings

    spec = SERVICES[command]
    try:
        settings = load_service_settings(require=spec.requires)
    except SettingsError as exc:
        print(f"{command}: {exc}", file=sys.stderr)
        return 1
    create_app = importlib.import_module(spec.module).create_app
    uvicorn.run(
        create_app(settings),
        host="0.0.0.0",  # noqa: S104  # the container's only interface; the Deployment decides exposure
        port=settings.port,
        loop="asyncio",  # never uvloop
        http="h11",
        workers=1,
        access_log=False,
        lifespan="on",
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1:
        print(USAGE, file=sys.stderr)
        return 2
    command = args[0]
    if command == "self-check":
        return _self_check()
    if command == "db-init":
        return _db_init()
    if command == "db-reset":
        return _db_reset()
    if command in SERVICES:
        return _serve(command)
    print(USAGE, file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
