"""Idempotency rule text for T1, T2 and A1 (brief Section 6.1 step 6)."""

IDEMPOTENCY_RULE = (
    "Client-generated UUIDv4. A repeated request with the same id and the same payload "
    "returns 200 and the original result, and writes nothing. A repeated request with the "
    "same id and a different payload returns 409 IDEMPOTENCY_CONFLICT."
)

ACCOUNT_ID_NOTE = (
    IDEMPOTENCY_RULE
    + " Optional (G4). Without it, a timeout followed by a second attempt can create a duplicate account."
)
