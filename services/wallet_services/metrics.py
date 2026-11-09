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
