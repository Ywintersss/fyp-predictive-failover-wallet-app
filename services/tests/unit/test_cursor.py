"""Opaque keyset cursors shared by Q1, Q3 and N2 (brief 4.6, item 4)."""

import base64
import json
import uuid
from datetime import UTC, datetime, timedelta, timezone

import pytest

from wallet_services import cursor
from wallet_services.errors import ApiError

AT = datetime(2026, 11, 9, 14, 29, 3, 600105, tzinfo=UTC)
ROW = uuid.UUID("0b8f3a5e-58b4-4c5e-9a43-5f3cf0f1f2a1")


@pytest.mark.parametrize("kind", ["q1", "q3", "n2"])
def test_round_trip_keeps_microseconds_and_the_id(kind: str) -> None:
    token = cursor.encode(kind, AT, ROW)
    assert cursor.decode(kind, token) == (AT, ROW)
    assert "=" not in token and token.isascii()


def test_a_non_utc_offset_round_trips_to_the_same_instant() -> None:
    kl = AT.astimezone(timezone(timedelta(hours=8)))
    decoded, _ = cursor.decode("q1", cursor.encode("q1", kl, ROW))
    assert decoded == AT


def _b64(payload: object) -> str:
    return base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")


@pytest.mark.parametrize(
    "token",
    [
        "", "!!!", "not base64 at all", "a" * 1000, _b64("just a string"), _b64(["q3", AT.isoformat()]),
        _b64(["q3", "2026-11-09T14:29:03", str(ROW)]),  # no offset
        _b64(["q3", "yesterday", str(ROW)]), _b64(["q3", AT.isoformat(), "not-a-uuid"]),
        _b64(["q3", 12, str(ROW)]), base64.urlsafe_b64encode(b"\xff\xfe").decode(),
    ],
)
def test_malformed_cursors_are_422(token: str) -> None:
    with pytest.raises(ApiError) as caught:
        cursor.decode("q3", token)
    assert (caught.value.status, caught.value.code) == (422, "VALIDATION_ERROR")


def test_a_cursor_from_another_route_is_422() -> None:
    with pytest.raises(ApiError) as caught:
        cursor.decode("q3", cursor.encode("q1", AT, ROW))
    assert caught.value.status == 422
