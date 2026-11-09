"""Prometheus metrics (brief C1, item 8). No label ever carries an ID."""

from prometheus_client import Counter, Histogram

REQUESTS = Counter("wallet_requests", "HTTP requests by route template and status.", ["route", "status"])
REQUEST_SECONDS = Histogram("wallet_request_seconds", "HTTP request duration by route template.", ["route"])
DB_ERRORS = Counter("wallet_db_errors", "Database failures by the error code they produced.", ["code"])
UPSTREAM_ERRORS = Counter("wallet_upstream_errors", "Failed Account Service calls by reason.", ["reason"])
EVENTS_DROPPED = Counter("wallet_events_dropped", "Event lines that could not be built or written.")
QUERY_REFUSED = Counter("wallet_query_refused", "Query requests refused because the server was not a replica (D185).", ["route"])
# README rule 6 names this counter without the wallet_ prefix.
NOTIFICATIONS_DROPPED = Counter("notifications_dropped", "N1 calls that did not get a 204 (D187).", ["reason"])

# Label values known in advance, created at 0 when a service starts. increase() and rate() take
# the first sample of a new series as its starting point, so a series born at 1 during a failover
# would show no failure at all. Open-ended values are not listed: upstream `status_<code>` reasons,
# and the route and status labels of the request metrics.
DB_ERROR_CODES = ("DB_UNAVAILABLE", "INTERNAL_ERROR")  # the only codes classify_db_error returns
UPSTREAM_REASONS = ("timeout", "connect", "transport", "bad_body")
QUERY_ROUTES = ("q1", "q2", "q3", "q4", "q5", "q6", "q7")
DROP_REASONS = ("timeout", "connect", "status", "other")


def initialise_series() -> None:
    """Create every known labelled series at 0. Idempotent: .labels() returns the existing child."""
    for code in DB_ERROR_CODES:
        DB_ERRORS.labels(code=code)
    for reason in UPSTREAM_REASONS:
        UPSTREAM_ERRORS.labels(reason=reason)
    for route in QUERY_ROUTES:
        QUERY_REFUSED.labels(route=route)
    for reason in DROP_REASONS:
        NOTIFICATIONS_DROPPED.labels(reason=reason)
