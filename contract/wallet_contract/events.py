"""Event envelope and measurement headers shared by the services and the Load Generator.

Services print one `EventEnvelope` per line to stdout as JSON Lines (D111). Events
explain outcomes, such as a timeout or a refused connection. They are never used to
compute a metric: metrics come from the Load Generator's acknowledgement records,
which are joined to events on `run_id` and `request_id` (D108, D110).

This module imports only the standard library and pydantic, so a consumer that
installs the package for the envelope never imports FastAPI (D112).
"""

import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Final, Literal

from pydantic import (
    UUID4,
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    StringConstraints,
    WithJsonSchema,
)

EVENT_SCHEMA_VERSION: Final = 1
"""Version of an event line's shape (D108). Independent of the package version."""

RUN_ID_HEADER: Final = "X-Run-Id"
"""Set by the Load Generator. Services only stamp it on events and forward it (D110)."""

REQUEST_ID_HEADER: Final = "X-Request-Id"
"""Set by the Load Generator, one canonical UUID per request (decided 2 Nov 2026)."""

# [0-9], not \d: \d matches any Unicode digit in both Python re and pydantic (CC-021).
RUN_ID_PATTERN: Final = r"^r-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}$"
"""D110: `r-YYYYMMDDTHHMMSSZ-xxxx`, UTC time plus four lowercase hex characters."""

EVENT_TYPE_PATTERN: Final = r"^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$"
"""Lowercase dotted name with at least two parts, for example `transfer.rejected`."""

SERVICE_PATTERN: Final = r"^[a-z][a-z0-9]*(-[a-z0-9]+)*$"
"""Lowercase words joined by hyphens, for example `loadgen` or `db-init`."""

_RUN_ID_RE: Final = re.compile(RUN_ID_PATTERN)
# Canonical 8-4-4-4-12 form only. uuid.UUID() alone would also accept braces,
# "urn:uuid:" and the 32-character form, so check the shape first.
_CANONICAL_UUID_RE: Final = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)


def utc_now() -> datetime:
    """The current time as an aware datetime in `datetime.UTC`."""
    return datetime.now(UTC)


def _require_utc(value: datetime) -> datetime:
    # Critical: reject any other offset instead of converting it, so an event
    # stamped with a local clock is caught rather than silently shifted (D108).
    if value.utcoffset() != timedelta(0):
        raise ValueError("emitted_at must be UTC (offset zero)")
    # Normalise to datetime.UTC so every offset-zero value serialises with "Z".
    return value.replace(tzinfo=UTC)


EventId = Annotated[UUID4, WithJsonSchema({"type": "string", "format": "uuid"})]
"""UUIDv4, published as the standard "uuid" format, like `ClientId` (CC-029)."""

UtcDatetime = Annotated[AwareDatetime, AfterValidator(_require_utc)]
EventType = Annotated[str, StringConstraints(pattern=EVENT_TYPE_PATTERN)]
ServiceLabel = Annotated[str, StringConstraints(pattern=SERVICE_PATTERN)]
RunId = Annotated[str, StringConstraints(pattern=RUN_ID_PATTERN)]


class EventEnvelope(BaseModel):
    """One event line, schema version 1 (D108).

    Any change to this shape raises `schema_version`; a v1 model is then kept for
    reading old files. `frozen=True` stops fields being reassigned, but it does
    not make the `attrs` dictionary itself immutable.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    event_id: EventId = Field(default_factory=uuid.uuid4, description="Unique ID of this event, UUIDv4.")
    schema_version: Literal[1] = Field(
        default=1, description="Version of the line's shape. A v1 model refuses any other version (D108)."
    )
    event_type: EventType = Field(description="Lowercase dotted name, for example transfer.rejected.")
    emitted_at: UtcDatetime = Field(
        default_factory=utc_now, description="When the event was emitted. UTC only; other offsets are rejected."
    )
    service: ServiceLabel = Field(description="Emitting component, lowercase words joined by hyphens.")
    run_id: RunId | None = Field(
        default=None, description="Run ID from X-Run-Id (D110). Null outside a run or when the header is malformed."
    )
    request_id: uuid.UUID | None = Field(
        default=None, description="Request ID from X-Request-Id. Null when absent or malformed."
    )
    attrs: dict[str, JsonValue] = Field(
        default_factory=dict, description="Event-specific details. JSON values only, so every line parses back."
    )


def new_run_id(now: datetime | None = None) -> str:
    """Return a D110 run ID for `now` (the current UTC time if not given).

    Raises ValueError if `now` is naive or has a non-zero UTC offset.
    """
    if now is None:
        now = utc_now()
    if now.utcoffset() != timedelta(0):
        raise ValueError("new_run_id needs an aware UTC datetime")
    return f"r-{now.strftime('%Y%m%dT%H%M%SZ')}-{secrets.token_hex(2)}"


def run_id_from_header(value: str | None) -> str | None:
    """Return the header value if it is a valid run ID, otherwise None.

    Never raises: a request must not fail because of a measurement header.
    """
    if not isinstance(value, str):
        return None
    return value if _RUN_ID_RE.fullmatch(value) else None


def request_id_from_header(value: str | None) -> uuid.UUID | None:
    """Return a UUID for the canonical hyphenated form (either case), otherwise None.

    Never raises: a request must not fail because of a measurement header.
    """
    if not isinstance(value, str) or not _CANONICAL_UUID_RE.fullmatch(value):
        return None
    return uuid.UUID(value)


def to_json_line(event: EventEnvelope) -> str:
    """Serialise an event as one JSON Lines record (D111).

    JSON escapes newlines inside strings, so the only newline is the final one.
    """
    return event.model_dump_json() + "\n"
