import json
from pathlib import Path
from typing import Any

from openapi_spec_validator import validate

COMMITTED = Path(__file__).resolve().parent.parent / "openapi.json"


def test_spec_declares_3_1(openapi_spec: dict[str, Any]) -> None:
    assert openapi_spec["openapi"].startswith("3.1.")


def test_committed_spec_validates_as_openapi_3_1() -> None:
    spec = json.loads(COMMITTED.read_text(encoding="utf-8"))
    # validate() picks the 3.1 validator from the "openapi" field and raises on any error.
    validate(spec)
