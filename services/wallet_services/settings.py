"""Settings from environment variables (brief Section 4b).

A missing or malformed variable stops the process at start-up with a message that
names the variable and never its value. Passwords are kept out of `repr`.
"""

import os
from collections.abc import Mapping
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
class ServiceSettings:
    pool_host: str
    pool_port: int
    port: int
    account_url: str | None
    writer_password: str = field(repr=False)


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


def load_init_settings(env: Mapping[str, str] | None = None) -> InitSettings:
    source = os.environ if env is None else env
    return InitSettings(
        host=_require(source, "WALLET_INIT_HOST"),
        port=_port(source, "WALLET_INIT_PORT"),
        superuser_password=_require(source, "WALLET_SUPERUSER_PASSWORD"),
        passwords={role: _require(source, var) for role, var in _PASSWORD_VARS.items()},
    )


def load_service_settings(env: Mapping[str, str] | None = None, *, need_account_url: bool = False) -> ServiceSettings:
    source = os.environ if env is None else env
    return ServiceSettings(
        pool_host=_require(source, "WALLET_POOL_HOST"),
        pool_port=_port(source, "WALLET_POOL_PORT"),
        port=_port(source, "WALLET_PORT", DEFAULT_PORT),
        account_url=_require(source, "WALLET_ACCOUNT_URL") if need_account_url else None,
        writer_password=_require(source, "WALLET_WRITER_PASSWORD"),
    )
