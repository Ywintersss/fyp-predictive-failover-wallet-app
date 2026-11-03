"""Seed account names and IDs shared by `db-init` and the Load Generator (D116, D117).

Seed account n (1 to 1000) is named `acct-NNNN` and has the UUIDv5 ID
`uuid5(SEED_ACCOUNT_NAMESPACE, seed_account_name(n))`. The namespace is itself
a UUIDv5, derived from the repository URL in the URL namespace:

    uuid5(NAMESPACE_URL, "https://github.com/Ywintersss/fyp-predictive-failover-wallet-app/seed-accounts")
    = 7dbe97d1-57c8-55e2-9c54-88cea002304b

Both sides compute the same IDs from these functions, so no list of IDs is
ever copied between repositories. Standard library only.
"""

import uuid
from typing import Final

SEED_ACCOUNT_NAMESPACE: Final = uuid.uuid5(
    uuid.NAMESPACE_URL,
    "https://github.com/Ywintersss/fyp-predictive-failover-wallet-app/seed-accounts",
)  # = 7dbe97d1-57c8-55e2-9c54-88cea002304b

SEED_ACCOUNT_COUNT: Final = 1000


def _check_index(n: int) -> None:
    # bool is a subclass of int, so reject it explicitly: True must not mean account 1.
    if isinstance(n, bool) or not isinstance(n, int):
        raise TypeError(f"seed account index must be an int, got {type(n).__name__}")
    if not 1 <= n <= SEED_ACCOUNT_COUNT:
        raise ValueError(f"seed account index must be between 1 and {SEED_ACCOUNT_COUNT}, got {n}")


def seed_account_name(n: int) -> str:
    """Return `acct-0001` for n = 1, up to `acct-1000`. Raises TypeError or ValueError."""
    _check_index(n)
    return f"acct-{n:04d}"


def seed_account_id(n: int) -> uuid.UUID:
    """Return the UUIDv5 ID of seed account n. Raises TypeError or ValueError."""
    return uuid.uuid5(SEED_ACCOUNT_NAMESPACE, seed_account_name(n))
