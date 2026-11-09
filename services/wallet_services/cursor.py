"""Opaque keyset cursors for Q1, Q3 and N2 (brief 4.6, item 4).

One format for every paginated route: base64url, without padding, of the JSON array
`[kind, created_at, id]`. `kind` names the route, so a cursor from another route is refused.
A malformed or foreign cursor is 422 VALIDATION_ERROR, never 500.
"""

import base64
import binascii
import json
from datetime import datetime
from typing import Final
from uuid import UUID

from wallet_contract.errors import ErrorCode

from wallet_services.errors import ApiError

# Far above any real cursor (about 100 characters); refuses junk before decoding it.
MAX_LENGTH: Final = 256


def encode(kind: str, created_at: datetime, row_id: UUID) -> str:
    payload = json.dumps([kind, created_at.isoformat(), str(row_id)], separators=(",", ":"))
    return base64.urlsafe_b64encode(payload.encode("ascii")).decode("ascii").rstrip("=")


def _invalid() -> ApiError:
    return ApiError(422, ErrorCode.VALIDATION_ERROR)


def decode(kind: str, token: str) -> tuple[datetime, UUID]:
    """The (created_at, id) key after which the next page starts. Raises ApiError 422 for anything else."""
    if not token or len(token) > MAX_LENGTH or not token.isascii():
        raise _invalid()
    try:
        raw = base64.b64decode(token + "=" * (-len(token) % 4), altchars=b"-_", validate=True)
        parts = json.loads(raw.decode("utf-8"))
    except (binascii.Error, ValueError):  # UnicodeDecodeError and JSONDecodeError are ValueErrors
        raise _invalid() from None
    if not (isinstance(parts, list) and len(parts) == 3 and all(isinstance(p, str) for p in parts)):
        raise _invalid()
    found_kind, at_text, id_text = parts
    if found_kind != kind:
        raise _invalid()
    try:
        created_at = datetime.fromisoformat(at_text)
        row_id = UUID(id_text)
    except ValueError:
        raise _invalid() from None
    if created_at.tzinfo is None:
        raise _invalid()
    return created_at, row_id
