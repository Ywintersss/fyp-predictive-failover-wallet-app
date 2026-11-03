"""The one HTTP client factory for service-to-service calls (brief C1, item 2)."""

from typing import Final

import httpx2

SERVICE_TIMEOUT_S: Final = 2.0


def make_client(base_url: str, *, transport: httpx2.AsyncBaseTransport | None = None) -> httpx2.AsyncClient:
    """2 s timeout, no proxy variables, and no retries (written out although 0 is the default)."""
    return httpx2.AsyncClient(
        base_url=base_url,
        timeout=httpx2.Timeout(SERVICE_TIMEOUT_S),
        # Critical: a proxy variable on the machine must never reroute internal calls.
        trust_env=False,
        transport=transport if transport is not None else httpx2.AsyncHTTPTransport(retries=0),
    )
