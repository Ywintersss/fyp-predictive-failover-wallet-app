"""SCRAM-SHA-256 verifiers in PostgreSQL's `rolpassword` format (RFC 5802, RFC 7677).

db-init computes the verifier here and sends `ALTER ROLE ... PASSWORD '<verifier>'`,
so the plaintext never reaches the server or its logs (brief Section 3.3, item 4).
Format: SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:<ServerKey>, all base64.
"""

import base64
import binascii
import hashlib
import hmac
import os
import re
from dataclasses import dataclass
from typing import Final

ITERATIONS: Final = 4096
SALT_BYTES: Final = 16
VERIFIER_PATTERN: Final = r"^SCRAM-SHA-256\$[0-9]+:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$"
_VERIFIER_RE: Final = re.compile(VERIFIER_PATTERN)
_PRINTABLE_ASCII_RE: Final = re.compile(r"^[\x21-\x7e]+$")


@dataclass(frozen=True)
class ScramVerifier:
    iterations: int
    salt: bytes
    stored_key: bytes
    server_key: bytes


def _check_password(password: str) -> None:
    # PostgreSQL runs the password through SASLprep, which is the identity only for
    # printable ASCII without spaces. Refuse anything else rather than risk a verifier
    # that never matches. The message never includes the password.
    if not _PRINTABLE_ASCII_RE.fullmatch(password):
        raise ValueError("password must be non-empty printable ASCII without spaces")


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def scram_verifier(password: str, salt: bytes, iterations: int) -> str:
    """Return the PostgreSQL SCRAM-SHA-256 verifier for `password`."""
    _check_password(password)
    salted = hashlib.pbkdf2_hmac("sha256", password.encode("ascii"), salt, iterations)
    client_key = hmac.digest(salted, b"Client Key", "sha256")
    stored_key = hashlib.sha256(client_key).digest()
    server_key = hmac.digest(salted, b"Server Key", "sha256")
    return f"SCRAM-SHA-256${iterations}:{_b64(salt)}${_b64(stored_key)}:{_b64(server_key)}"


def new_verifier(password: str) -> str:
    """A verifier with a fresh random salt and the standard iteration count."""
    return scram_verifier(password, os.urandom(SALT_BYTES), ITERATIONS)


def is_valid_verifier(value: str) -> bool:
    """True when `value` has the verifier shape, so it is safe to place in SQL quotes."""
    return _VERIFIER_RE.fullmatch(value) is not None


def parse_verifier(stored: str | None) -> ScramVerifier | None:
    """Parse a stored `rolpassword`. None for NULL, MD5 or any malformed value."""
    if stored is None or not is_valid_verifier(stored):
        return None
    try:
        _, rest = stored.split("$", 1)
        iter_salt, keys = rest.split("$", 1)
        iterations_text, salt_text = iter_salt.split(":", 1)
        stored_text, server_text = keys.split(":", 1)
        return ScramVerifier(
            iterations=int(iterations_text),
            salt=base64.b64decode(salt_text, validate=True),
            stored_key=base64.b64decode(stored_text, validate=True),
            server_key=base64.b64decode(server_text, validate=True),
        )
    except (ValueError, binascii.Error):
        return None


def verifier_matches(stored: str | None, password: str) -> bool:
    """True when `stored` is a SCRAM verifier of `password` (recomputed with its own salt and iterations)."""
    parsed = parse_verifier(stored)
    if parsed is None:
        return False
    recomputed = scram_verifier(password, parsed.salt, parsed.iterations)
    return hmac.compare_digest(recomputed, stored or "")
