import copy
from typing import Any

import pytest

from wallet_contract.app import app


@pytest.fixture(scope="session")
def openapi_spec() -> dict[str, Any]:
    # Deep copy so no test can mutate FastAPI's cached schema.
    return copy.deepcopy(app.openapi())
