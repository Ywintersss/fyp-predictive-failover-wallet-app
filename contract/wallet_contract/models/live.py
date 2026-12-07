"""Live feed of a demo run (plan v1.1 Section 4.2, D372).

The Load Generator serves it inside the cluster; the Control API relays it to browsers.
Imports only pydantic and the standard library, never FastAPI (plan 4.5 item 2).
"""

from typing import Literal

from pydantic import AwareDatetime, BaseModel


class LiveSecond(BaseModel):
    t_s: int  # whole second since load start; closed seconds only
    transfers_ok: int
    transfers_failed: int  # any transfer outcome other than ack
    reads_ok: int
    reads_failed: int


class LiveSample(BaseModel):
    t_s: float
    op: Literal["transfer", "balance_read"]
    # The Load Generator's own outcome values (its records.py).
    outcome: Literal["ack", "rejected", "server_error", "timeout", "conn_error"]
    latency_ms: float | None


class LiveFeed(BaseModel):
    run_id: str
    mode: Literal["demo"]
    seconds: list[LiveSecond]  # buckets with t_s > the request's after_s, oldest first
    samples: list[LiveSample]  # newest 20 at most, newest first
    totals: LiveSecond  # whole run so far; t_s is the latest closed second
    checked_at: AwareDatetime
