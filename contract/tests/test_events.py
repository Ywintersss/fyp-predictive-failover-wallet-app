import json
import re
import subprocess
import sys
import uuid
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

import pytest
from pydantic import ValidationError

from wallet_contract.events import (
    EVENT_SCHEMA_VERSION,
    EVENT_TYPE_PATTERN,
    REQUEST_ID_HEADER,
    RUN_ID_HEADER,
    RUN_ID_PATTERN,
    SERVICE_PATTERN,
    EventEnvelope,
    new_run_id,
    request_id_from_header,
    run_id_from_header,
    to_json_line,
    utc_now,
)

CONTRACT_DIR = Path(__file__).resolve().parent.parent
PLUS_EIGHT = timezone(timedelta(hours=8))
VALID_RUN_ID = "r-20261102T071200Z-a3f9"


def _event(**overrides: object) -> EventEnvelope:
    fields: dict[str, object] = {"event_type": "transfer.rejected", "service": "transaction"}
    fields.update(overrides)
    return EventEnvelope(**fields)  # type: ignore[arg-type]


# --- constants -------------------------------------------------------------


def test_constants_have_the_register_values() -> None:
    assert EVENT_SCHEMA_VERSION == 1
    assert RUN_ID_HEADER == "X-Run-Id"
    assert REQUEST_ID_HEADER == "X-Request-Id"


def test_patterns_use_ascii_digit_classes_only() -> None:
    for pattern in (RUN_ID_PATTERN, EVENT_TYPE_PATTERN, SERVICE_PATTERN):
        assert r"\d" not in pattern


# --- 2.1 defaults ----------------------------------------------------------


def test_defaults() -> None:
    before = datetime.now(UTC)
    event = EventEnvelope(event_type="transfer.rejected", service="transaction")
    after = datetime.now(UTC)

    assert isinstance(event.event_id, uuid.UUID)
    assert event.event_id.version == 4
    assert event.schema_version == 1
    assert before - timedelta(seconds=5) <= event.emitted_at <= after + timedelta(seconds=5)
    assert event.emitted_at.utcoffset() == timedelta(0)
    assert event.run_id is None
    assert event.request_id is None
    assert event.attrs == {}


def test_each_default_event_id_is_new() -> None:
    assert _event().event_id != _event().event_id


def test_utc_now_is_aware_utc() -> None:
    now = utc_now()
    assert now.tzinfo is UTC


# --- 2.2 emitted_at --------------------------------------------------------


def test_emitted_at_rejects_naive() -> None:
    with pytest.raises(ValidationError):
        _event(emitted_at=datetime(2026, 11, 2, 7, 12, 0))


def test_emitted_at_rejects_non_zero_offset() -> None:
    with pytest.raises(ValidationError):
        _event(emitted_at=datetime(2026, 11, 2, 15, 12, 0, tzinfo=PLUS_EIGHT))


def test_emitted_at_rejects_non_zero_offset_from_json() -> None:
    line = to_json_line(_event()).replace("Z", "+08:00", 1)
    with pytest.raises(ValidationError):
        EventEnvelope.model_validate_json(line)


@pytest.mark.parametrize("tz", [UTC, timezone(timedelta(0))], ids=["datetime.UTC", "timedelta(0)"])
def test_emitted_at_accepts_offset_zero_and_serialises_with_z(tz: timezone) -> None:
    event = _event(emitted_at=datetime(2026, 11, 2, 7, 12, 0, tzinfo=tz))
    assert event.emitted_at.tzinfo is UTC
    dumped = json.loads(event.model_dump_json())
    assert dumped["emitted_at"] == "2026-11-02T07:12:00Z"


def test_emitted_at_offset_zero_from_json_is_normalised_to_utc() -> None:
    # pydantic parses "+00:00" into its own TzInfo, not datetime.UTC.
    line = to_json_line(_event()).replace("Z", "+00:00", 1)
    event = EventEnvelope.model_validate_json(line)
    assert event.emitted_at.tzinfo is UTC
    assert json.loads(event.model_dump_json())["emitted_at"].endswith("Z")


# --- 2.3 schema_version ----------------------------------------------------


def test_schema_version_2_is_rejected() -> None:
    with pytest.raises(ValidationError):
        _event(schema_version=2)


def test_v2_line_is_rejected() -> None:
    data = json.loads(to_json_line(_event()))
    data["schema_version"] = 2
    with pytest.raises(ValidationError):
        EventEnvelope.model_validate_json(json.dumps(data))


# --- 2.4 extra fields and frozen -------------------------------------------


def test_unknown_field_is_rejected() -> None:
    with pytest.raises(ValidationError):
        _event(severity="high")


def test_fields_cannot_be_reassigned() -> None:
    event = _event()
    with pytest.raises(ValidationError):
        event.service = "query"  # type: ignore[misc]


# --- 2.5 event_type --------------------------------------------------------


@pytest.mark.parametrize("value", ["transfer.rejected", "db.connect_timeout", "a.b.c"])
def test_event_type_accepts(value: str) -> None:
    assert _event(event_type=value).event_type == value


@pytest.mark.parametrize(
    "value",
    ["Transfer.Rejected", "transfer", "transfer..x", "transfer.rejected.", "transfer .rejected",
     "transfer.rejected\n", ".transfer", "1db.timeout", ""],
)
def test_event_type_rejects(value: str) -> None:
    with pytest.raises(ValidationError):
        _event(event_type=value)


# --- 2.6 service -----------------------------------------------------------


@pytest.mark.parametrize("value", ["loadgen", "db-init", "control-plane", "transaction"])
def test_service_accepts(value: str) -> None:
    assert _event(service=value).service == value


@pytest.mark.parametrize("value", ["Loadgen", "db_init", "-x", "x-", "db--init", "", "loadgen\n"])
def test_service_rejects(value: str) -> None:
    with pytest.raises(ValidationError):
        _event(service=value)


# --- 2.7 run_id ------------------------------------------------------------


def test_run_id_accepts_the_d110_form() -> None:
    assert _event(run_id=VALID_RUN_ID).run_id == VALID_RUN_ID


@pytest.mark.parametrize(
    "value",
    [
        "r-20261102T071200Z-A3F9",  # uppercase hex
        "r-20261102T071200-a3f9",  # missing Z
        "r-20261102T071200Z",  # missing suffix
        "r-2026110٢T071200Z-a3f9",  # Arabic-Indic digit two
        "r-20261102T071200Z-a3f9\n",
        "",
    ],
)
def test_run_id_rejects(value: str) -> None:
    with pytest.raises(ValidationError):
        _event(run_id=value)


# --- 2.8 new_run_id --------------------------------------------------------


def test_new_run_id_matches_the_pattern() -> None:
    assert re.fullmatch(RUN_ID_PATTERN, new_run_id())


def test_new_run_id_uses_the_given_time() -> None:
    run_id = new_run_id(datetime(2026, 11, 2, 7, 12, 0, tzinfo=UTC))
    assert run_id.startswith("r-20261102T071200Z-")
    assert re.fullmatch(RUN_ID_PATTERN, run_id)


def test_new_run_id_accepts_timedelta_zero() -> None:
    run_id = new_run_id(datetime(2026, 11, 2, 7, 12, 0, tzinfo=timezone(timedelta(0))))
    assert run_id.startswith("r-20261102T071200Z-")


@pytest.mark.parametrize(
    "now",
    [datetime(2026, 11, 2, 7, 12, 0), datetime(2026, 11, 2, 15, 12, 0, tzinfo=PLUS_EIGHT)],
    ids=["naive", "+08:00"],
)
def test_new_run_id_rejects_non_utc(now: datetime) -> None:
    with pytest.raises(ValueError):
        new_run_id(now)


# --- 2.9 run_id_from_header ------------------------------------------------


def test_run_id_from_header_none() -> None:
    assert run_id_from_header(None) is None


def test_run_id_from_header_valid_value_unchanged() -> None:
    assert run_id_from_header(VALID_RUN_ID) == VALID_RUN_ID


@pytest.mark.parametrize(
    "value",
    ["", "r-20261102T071200Z-A3F9", "r-2026110٢T071200Z-a3f9", VALID_RUN_ID + "\n",
     " " + VALID_RUN_ID, "x" * 10_000],
)
def test_run_id_from_header_malformed_gives_none(value: str) -> None:
    assert run_id_from_header(value) is None


def test_run_id_from_header_never_raises_on_wrong_type() -> None:
    assert run_id_from_header(123) is None  # type: ignore[arg-type]
    assert run_id_from_header(b"r-20261102T071200Z-a3f9") is None  # type: ignore[arg-type]


# --- 2.10 request_id_from_header -------------------------------------------

CANONICAL = "3f2b8c1e-4d5a-4e6f-9a7b-1c2d3e4f5a6b"


@pytest.mark.parametrize("value", [CANONICAL, CANONICAL.upper()], ids=["lower", "upper"])
def test_request_id_from_header_canonical(value: str) -> None:
    assert request_id_from_header(value) == uuid.UUID(CANONICAL)


@pytest.mark.parametrize(
    "value",
    [
        None,
        "",
        "{" + CANONICAL + "}",
        "urn:uuid:" + CANONICAL,
        CANONICAL.replace("-", ""),
        CANONICAL + "\n",
        "not-a-uuid",
        "x" * 10_000,
        123,
    ],
)
def test_request_id_from_header_other_forms_give_none(value: object) -> None:
    assert request_id_from_header(value) is None  # type: ignore[arg-type]


def test_request_id_serialises_canonical_lowercase() -> None:
    event = _event(request_id=uuid.UUID(CANONICAL.upper()))
    assert json.loads(event.model_dump_json())["request_id"] == CANONICAL


# --- 2.11 attrs ------------------------------------------------------------


def test_attrs_accepts_json_values() -> None:
    attrs = {"nested": {"a": [1, 2.5, True, None, "s"]}, "n": 3, "flag": False, "none": None}
    assert _event(attrs=attrs).attrs == attrs


def test_attrs_rejects_non_json_values() -> None:
    with pytest.raises(ValidationError):
        _event(attrs={"bad": object()})


# --- 2.12 to_json_line -----------------------------------------------------


def test_to_json_line_is_one_line_and_round_trips() -> None:
    event = _event(
        run_id=VALID_RUN_ID,
        request_id=uuid.UUID(CANONICAL),
        attrs={"message": "line one\nline two\r\n", "nested": {"k": "a\nb"}},
    )
    line = to_json_line(event)
    assert line.endswith("\n")
    assert line.count("\n") == 1
    assert "\r" not in line
    assert EventEnvelope.model_validate_json(line) == event


# --- 2.13 import isolation -------------------------------------------------


def test_events_module_does_not_import_fastapi() -> None:
    code = (
        "import sys, wallet_contract.events; "
        "print(sorted(m for m in sys.modules if m.split('.')[0] in ('fastapi', 'starlette', 'wallet_contract')))"
    )
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=CONTRACT_DIR, check=True, capture_output=True, text=True
    )
    loaded = result.stdout.strip()
    assert "fastapi" not in loaded
    assert "starlette" not in loaded
    assert "wallet_contract.app" not in loaded
