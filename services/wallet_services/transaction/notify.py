"""N1: tell the Notification Service about a newly committed transfer (D187, README rule 6, brief 4.8).

Runs as a FastAPI background task after the 201 has been sent, with its own 2 s client and no
retry. Critical: the task must never raise. An exception in a background task makes uvicorn
close the keep-alive connection, which fails the next, unrelated request on it (brief 4.8,
item 5). So everything is inside one `try ... except Exception`, and a failure is only counted
in `notifications_dropped_total{reason}` and explained by a `notification.dropped` event.
"""

from decimal import Decimal
from typing import Final

import httpx2
from wallet_contract.models.internal import N1_PATH, NotificationCreate
from wallet_contract.models.transactions import Transfer

from wallet_services.context import forward_headers
from wallet_services.events import emit
from wallet_services.metrics import NOTIFICATIONS_DROPPED

_CENTS: Final = Decimal("0.01")


def message_for(amount: Decimal) -> str:
    """`Received RM 12.34`, from the Decimal. No sender name: `_LOCK` stays as measured (CC-106, item 2)."""
    return f"Received RM {format(amount.quantize(_CENTS), 'f')}"


def _dropped(reason: str, exc: BaseException | None, status: int | None) -> None:
    NOTIFICATIONS_DROPPED.labels(reason=reason).inc()
    emit("notification.dropped", reason=reason, exception=type(exc).__name__ if exc else None, status=status)


async def send_notification(client: httpx2.AsyncClient, transfer: Transfer) -> None:
    """POST N1 for the receiving account. Returns normally whatever happens."""
    try:
        body = NotificationCreate(
            transaction_id=transfer.id,
            account_id=transfer.to_account_id,
            message=message_for(transfer.amount),
            amount=transfer.amount,
        )
        # The task runs inside the request's context, so the run and request IDs are still set.
        response = await client.post(N1_PATH, json=body.model_dump(mode="json"), headers=forward_headers())
        if response.status_code != 204:
            _dropped("status", None, response.status_code)
    except httpx2.TimeoutException as exc:  # connect, read, write and pool timeouts
        _dropped("timeout", exc, None)
    except httpx2.ConnectError as exc:
        _dropped("connect", exc, None)
    except Exception as exc:  # noqa: BLE001  # critical: never raise from a background task
        _dropped("other", exc, None)
