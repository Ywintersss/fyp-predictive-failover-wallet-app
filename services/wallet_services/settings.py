"""Settings from environment variables (brief Section 4b).

A missing or malformed variable stops the process at start-up with a message that
names the variable and never its value. Passwords are kept out of `repr`.
"""

import os
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from typing import Final

SUPERUSER: Final = "postgres"
OWNER_ROLE: Final = "wallet_owner"
WRITER_ROLE: Final = "wallet_writer"
READER_ROLE: Final = "wallet_reader"
ROLES: Final = (OWNER_ROLE, WRITER_ROLE, READER_ROLE)
DATABASE: Final = "wallet"
POOL_DB_RW: Final = "wallet_rw"
POOL_DB_RO: Final = "wallet_ro"
DEFAULT_PORT: Final = 8000

_PASSWORD_VARS: Final = {
    OWNER_ROLE: "WALLET_OWNER_PASSWORD",
    WRITER_ROLE: "WALLET_WRITER_PASSWORD",
    READER_ROLE: "WALLET_READER_PASSWORD",
}


class SettingsError(Exception):
    """A required setting is missing or malformed. The message never holds a value."""


@dataclass(frozen=True)
class InitSettings:
    host: str
    port: int
    superuser_password: str = field(repr=False)
    passwords: dict[str, str] = field(repr=False)


@dataclass(frozen=True)
class ResetSettings:
    """`db-reset` settings. Least privilege: the superuser and owner passwords only (brief 4.2, item 2)."""

    host: str
    port: int
    replicas: int
    timeout_s: int
    superuser_password: str = field(repr=False)
    owner_password: str = field(repr=False)


@dataclass(frozen=True)
class ServiceSettings:
    """One service's settings. Optional here; `cli._serve()` requires each per command (least privilege)."""

    pool_host: str
    pool_port: int
    port: int
    account_url: str | None = None
    notification_url: str | None = None
    writer_password: str | None = field(default=None, repr=False)
    reader_password: str | None = field(default=None, repr=False)


# ServiceSettings field for each optional variable.
_SERVICE_OPTIONAL: Final = {
    "WALLET_ACCOUNT_URL": "account_url",
    "WALLET_NOTIFICATION_URL": "notification_url",
    "WALLET_WRITER_PASSWORD": "writer_password",
    "WALLET_READER_PASSWORD": "reader_password",
}


def _require(env: Mapping[str, str], name: str) -> str:
    value = env.get(name)
    if not value:
        raise SettingsError(f"missing required environment variable {name}")
    return value


def _port(env: Mapping[str, str], name: str, default: int | None = None) -> int:
    raw = env.get(name)
    if not raw:
        if default is None:
            raise SettingsError(f"missing required environment variable {name}")
        return default
    if not raw.isascii() or not raw.isdigit() or not 1 <= int(raw) <= 65535:
        raise SettingsError(f"environment variable {name} must be a TCP port number")
    return int(raw)


def _whole_number(env: Mapping[str, str], name: str, *, minimum: int, default: int | None = None) -> int:
    raw = env.get(name)
    if not raw:
        if default is None:
            raise SettingsError(f"missing required environment variable {name}")
        return default
    if not raw.isascii() or not raw.isdigit() or int(raw) < minimum:
        raise SettingsError(f"environment variable {name} must be a whole number of at least {minimum}")
    return int(raw)


def load_init_settings(env: Mapping[str, str] | None = None) -> InitSettings:
    source = os.environ if env is None else env
    return InitSettings(
        host=_require(source, "WALLET_INIT_HOST"),
        port=_port(source, "WALLET_INIT_PORT"),
        superuser_password=_require(source, "WALLET_SUPERUSER_PASSWORD"),
        passwords={role: _require(source, var) for role, var in _PASSWORD_VARS.items()},
    )


def load_service_settings(env: Mapping[str, str] | None = None, *, require: Iterable[str] = ()) -> ServiceSettings:
    """Read the service variables. Each name in `require` must be set; the others may be absent."""
    source = os.environ if env is None else env
    required = set(require)
    unknown = required - set(_SERVICE_OPTIONAL)
    if unknown:
        raise ValueError(f"not a service variable: {', '.join(sorted(unknown))}")
    optional = {
        field_name: _require(source, var) if var in required else (source.get(var) or None)
        for var, field_name in _SERVICE_OPTIONAL.items()
    }
    return ServiceSettings(
        pool_host=_require(source, "WALLET_POOL_HOST"),
        pool_port=_port(source, "WALLET_POOL_PORT"),
        port=_port(source, "WALLET_PORT", DEFAULT_PORT),
        **optional,
    )


def need(value: str | None, name: str) -> str:
    """A setting an app cannot start without, as a plain str. Names the variable, never the value."""
    if not value:
        raise SettingsError(f"missing required environment variable {name}")
    return value


def load_reset_settings(env: Mapping[str, str] | None = None) -> ResetSettings:
    source = os.environ if env is None else env
    return ResetSettings(
        host=_require(source, "WALLET_INIT_HOST"),
        port=_port(source, "WALLET_INIT_PORT"),
        # Required, no default: the expected replica count is a fact about the cluster (D190).
        replicas=_whole_number(source, "WALLET_RESET_REPLICAS", minimum=0),
        timeout_s=_whole_number(source, "WALLET_RESET_TIMEOUT_S", minimum=1, default=60),
        superuser_password=_require(source, "WALLET_SUPERUSER_PASSWORD"),
        owner_password=_require(source, _PASSWORD_VARS[OWNER_ROLE]),
    )
