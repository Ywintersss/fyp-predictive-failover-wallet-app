import uuid

import pytest

from wallet_contract.seed import (
    SEED_ACCOUNT_COUNT,
    SEED_ACCOUNT_NAMESPACE,
    seed_account_id,
    seed_account_name,
)

# Values computed independently with Python's uuid module (brief A3, item 2).
PINNED = [
    (1, "acct-0001", "b26e716d-611b-5249-80e3-ef020da47b16"),
    (2, "acct-0002", "059bc9e8-c628-5df1-86f1-3f25a4f312d0"),
    (5, "acct-0005", "9f4a6d90-8bfb-56f9-8e7e-30570e34e452"),
    (1000, "acct-1000", "584ec786-7bec-5d9a-8f43-9d79694ad5b6"),
]


def test_namespace_is_pinned() -> None:
    assert SEED_ACCOUNT_NAMESPACE == uuid.UUID("7dbe97d1-57c8-55e2-9c54-88cea002304b")


def test_namespace_derivation() -> None:
    derived = uuid.uuid5(
        uuid.NAMESPACE_URL, "https://github.com/Ywintersss/fyp-predictive-failover-wallet-app/seed-accounts"
    )
    assert SEED_ACCOUNT_NAMESPACE == derived


def test_count_is_1000() -> None:
    assert SEED_ACCOUNT_COUNT == 1000


@pytest.mark.parametrize(("n", "name", "account_id"), PINNED)
def test_pinned_names_and_ids(n: int, name: str, account_id: str) -> None:
    assert seed_account_name(n) == name
    assert seed_account_id(n) == uuid.UUID(account_id)


def test_ids_are_distinct_and_version_5() -> None:
    ids = [seed_account_id(n) for n in range(1, SEED_ACCOUNT_COUNT + 1)]
    assert len(set(ids)) == SEED_ACCOUNT_COUNT
    assert all(account_id.version == 5 for account_id in ids)


@pytest.mark.parametrize("n", [0, 1001, -1])
def test_out_of_range_is_value_error(n: int) -> None:
    with pytest.raises(ValueError):
        seed_account_name(n)
    with pytest.raises(ValueError):
        seed_account_id(n)


@pytest.mark.parametrize("n", [True, False, "1", 1.0, None])
def test_non_int_is_type_error(n: object) -> None:
    with pytest.raises(TypeError):
        seed_account_name(n)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        seed_account_id(n)  # type: ignore[arg-type]
