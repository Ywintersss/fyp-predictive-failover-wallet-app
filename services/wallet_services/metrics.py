"""Prometheus metrics (brief C1, item 8). No label ever carries an ID."""

from prometheus_client import Counter

EVENTS_DROPPED = Counter("wallet_events_dropped", "Event lines that could not be built or written.")
