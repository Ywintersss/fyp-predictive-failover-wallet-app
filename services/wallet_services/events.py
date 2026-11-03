"""The one way to emit an event (brief rule 10, Section 3.2, item 8).

Events are `EventEnvelope` JSON lines on stdout (D111). Emission never fails a
request: any error becomes one plain stderr line and a tick of
`wallet_events_dropped_total`.
"""

import sys

from wallet_contract.events import EventEnvelope, to_json_line

from wallet_services import context
from wallet_services.metrics import EVENTS_DROPPED

_service = "wallet-services"


def set_service(label: str) -> None:
    """Set the `service` label for this process, for example `transaction` or `db-init`."""
    global _service
    _service = label


def _write_stdout(text: str) -> None:
    sys.stdout.write(text)
    sys.stdout.flush()


def emit(event_type: str, **attrs: object) -> None:
    """Build and write one event line. Never raises."""
    try:
        envelope = EventEnvelope(
            event_type=event_type,
            service=_service,
            run_id=context.current_run_id(),
            request_id=context.current_request_id(),
            attrs=attrs,  # type: ignore[arg-type]  # validated as JSON values by the model
        )
        _write_stdout(to_json_line(envelope))
    except Exception as exc:  # noqa: BLE001  # critical: an event must never fail the request
        EVENTS_DROPPED.inc()
        try:
            sys.stderr.write(f"event dropped: {event_type!r} {type(exc).__name__}\n")
            sys.stderr.flush()
        except Exception:  # noqa: BLE001, S110  # stderr itself is gone; the counter already recorded it
            pass
