"""Idempotency rule text and the client-generated ID type for T1, T2 and A1 (brief Section 6.1 step 6)."""

from typing import Annotated

from pydantic import UUID4, WithJsonSchema

SAME_PAYLOAD_RULE = (
    'Payloads are compared on validated values, with amounts compared as Decimal, so "250.5" equals "250.50".'
)

IDEMPOTENCY_RULE = (
    "Client-generated UUIDv4. A repeated request with the same id and the same payload "
    "returns 200 and the original result, and writes nothing. A repeated request with the "
    "same id and a different payload returns 409 IDEMPOTENCY_CONFLICT. " + SAME_PAYLOAD_RULE
)

ACCOUNT_ID_NOTE = (
    IDEMPOTENCY_RULE
    + " Optional (G4). Without it, a timeout followed by a second attempt can create a duplicate account."
)

# Validates as version 4, but publishes the standard "uuid" format; "uuid4" is not a
# JSON Schema format and strict validators reject it (CC-029).
ClientId = Annotated[UUID4, WithJsonSchema({"type": "string", "format": "uuid"})]
