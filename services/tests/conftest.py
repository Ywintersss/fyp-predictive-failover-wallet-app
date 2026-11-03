import os

import pytest


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    """Skip tests marked "db" unless WALLET_DB_TESTS=1 (they need the dev port-forwards)."""
    if os.environ.get("WALLET_DB_TESTS") == "1":
        return
    skip_db = pytest.mark.skip(reason="database test; set WALLET_DB_TESTS=1 to run")
    for item in items:
        if "db" in item.keywords:
            item.add_marker(skip_db)
