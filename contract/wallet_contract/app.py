"""Stub FastAPI app. Emits the public OpenAPI contract; every route returns 501.

Not included: /internal/* (N1), /healthz and /metrics. Those belong to the real
services and are not part of the UI contract.
"""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, FastAPI, Header, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

from wallet_contract.errors import ErrorCode, make_error
from wallet_contract.idempotency import ACCOUNT_ID_NOTE, IDEMPOTENCY_RULE
from wallet_contract.models.accounts import Account, AccountCreate
from wallet_contract.models.demo import DemoDecisionRequest, DemoStartRequest, DemoStatus
from wallet_contract.models.ghost import GhostRun
from wallet_contract.models.live import LiveFeed
from wallet_contract.models.loadgen import LoadgenStatus
from wallet_contract.models.notifications import MarkReadRequest, MarkReadResult, NotificationPage
from wallet_contract.models.query import (
    MONTH_PATTERN,
    AccountSummaryPage,
    DirectionFilter,
    HistoryPage,
    MonthSummary,
    RecipientList,
)
from wallet_contract.models.status import ServiceName, ServiceStatus
from wallet_contract.models.transactions import TopUp, TopUpCreate, Transaction, Transfer, TransferCreate
from wallet_contract.responses import error_responses

E = ErrorCode

app = FastAPI(
    title="Wallet API",
    # The HTTP API's version. Independent of the package version in pyproject.toml;
    # it changes only when a route changes. Changing it changes openapi.json.
    version="0.3.0",
    description="Public contract for the FYP wallet UI. Money is always a decimal string.",
)


class CsvResponse(Response):
    media_type = "text/csv"


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    # Replace FastAPI's default 422 body with the shared envelope.
    message = "; ".join(
        f"{'.'.join(str(part) for part in err['loc'])}: {err['msg']}" for err in exc.errors()
    )
    envelope = make_error(E.VALIDATION_ERROR, message or "Request validation failed.")
    return JSONResponse(status_code=422, content=envelope.model_dump(mode="json"))


def not_implemented() -> JSONResponse:
    """Every stub route returns this. 501 is deliberately not documented (CC-019)."""
    envelope = make_error(E.INTERNAL_ERROR, "Not implemented. This is the contract stub.")
    return JSONResponse(status_code=501, content=envelope.model_dump(mode="json"))


def _repeat(model: type, what: str) -> dict[int | str, dict[str, object]]:
    return {200: {"model": model, "description": f"Idempotent repeat. Returns the original {what}."}}


Limit20 = Annotated[int, Query(ge=1, le=100)]

# ---- Account Service ---------------------------------------------------------
accounts = APIRouter(prefix="/api/accounts", tags=["accounts"])


@accounts.post(
    "",
    status_code=201,
    response_model=Account,
    description="A1. Open an account. " + ACCOUNT_ID_NOTE,
    responses={
        **_repeat(Account, "account"),
        **error_responses({409: [E.IDEMPOTENCY_CONFLICT], 422: [E.VALIDATION_ERROR], 503: [E.DB_UNAVAILABLE]}),
    },
)
async def create_account(body: AccountCreate) -> JSONResponse:
    return not_implemented()


@accounts.get(
    "/{account_id}",
    response_model=Account,
    description="A2. Read an account from the primary.",
    responses=error_responses(
        {404: [E.ACCOUNT_NOT_FOUND], 422: [E.VALIDATION_ERROR], 503: [E.DB_UNAVAILABLE]}
    ),
)
async def get_account(account_id: UUID) -> JSONResponse:
    return not_implemented()


# ---- Transaction Service -----------------------------------------------------
transactions = APIRouter(prefix="/api", tags=["transactions"])


@transactions.post(
    "/transfers",
    status_code=201,
    response_model=Transfer,
    description=(
        "T1. One database transaction on the primary: deduct, credit and record together. "
        "Rejected attempts write nothing. " + IDEMPOTENCY_RULE
    ),
    responses={
        **_repeat(Transfer, "transfer"),
        **error_responses(
            {
                404: [E.ACCOUNT_NOT_FOUND],
                409: [E.IDEMPOTENCY_CONFLICT],
                422: [E.VALIDATION_ERROR, E.SAME_ACCOUNT, E.CURRENCY_MISMATCH, E.INSUFFICIENT_FUNDS],
                503: [E.DB_UNAVAILABLE, E.UPSTREAM_UNAVAILABLE],
            }
        ),
    },
)
async def create_transfer(body: TransferCreate) -> JSONResponse:
    return not_implemented()


@transactions.post(
    "/topups",
    status_code=201,
    response_model=TopUp,
    description=(
        "T2. Add money to one account, at most 10000.00 per top-up. One transaction on the primary; "
        "the account's existence is checked inside it, so no Account Service call is made. " + IDEMPOTENCY_RULE
    ),
    responses={
        **_repeat(TopUp, "top-up"),
        **error_responses(
            {
                # No Account Service call: existence is checked inside the top-up transaction (CC-026).
                404: [E.ACCOUNT_NOT_FOUND],
                409: [E.IDEMPOTENCY_CONFLICT],
                422: [E.VALIDATION_ERROR],
                503: [E.DB_UNAVAILABLE],
            }
        ),
    },
)
async def create_topup(body: TopUpCreate) -> JSONResponse:
    return not_implemented()


@transactions.get(
    "/transactions/{transaction_id}",
    response_model=Transaction,
    description=(
        "T3. Read a transfer or top-up from the primary. Used by 'Check status'. "
        "404 means the transaction was never committed."
    ),
    responses=error_responses(
        {404: [E.TRANSACTION_NOT_FOUND], 422: [E.VALIDATION_ERROR], 503: [E.DB_UNAVAILABLE]}
    ),
)
async def get_transaction(transaction_id: UUID) -> JSONResponse:
    return not_implemented()


# ---- Query Service (replica only) --------------------------------------------
query = APIRouter(prefix="/api/query", tags=["query"])
READ_ERRORS = {422: [E.VALIDATION_ERROR], 503: [E.DB_UNAVAILABLE]}
ACCOUNT_READ_ERRORS = {404: [E.ACCOUNT_NOT_FOUND], **READ_ERRORS}


@query.get(
    "/accounts",
    response_model=AccountSummaryPage,
    description=(
        "Q1. List accounts for the picker. With q, only accounts whose owner_name contains q,"
        " ignoring case. q is plain text: % and _ are not wildcards."
    ),
    responses=error_responses(READ_ERRORS),
)
async def list_accounts(
    limit: Annotated[int, Query(ge=1, le=50)] = 50,
    cursor: str | None = None,
    q: Annotated[str | None, Query(min_length=1, max_length=100)] = None,
) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}",
    response_model=Account,
    description="Q2. Account and balance from the replica. May lag; compare updated_at.",
    responses=error_responses(ACCOUNT_READ_ERRORS),
)
async def query_account(account_id: UUID) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}/transactions",
    response_model=HistoryPage,
    description=(
        "Q3. History, newest first. Omit direction for all rows. "
        "'in' includes top-ups as well as received transfers; 'out' is sent transfers."
    ),
    responses=error_responses(ACCOUNT_READ_ERRORS),
)
async def query_history(
    account_id: UUID,
    direction: DirectionFilter | None = None,
    limit: Limit20 = 20,
    cursor: str | None = None,
) -> JSONResponse:
    return not_implemented()


@query.get(
    "/transactions/{transaction_id}",
    response_model=Transaction,
    description="Q4. One transaction from the replica. A just-committed one may be missing briefly.",
    responses=error_responses({404: [E.TRANSACTION_NOT_FOUND], **READ_ERRORS}),
)
async def query_transaction(transaction_id: UUID) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}/summary",
    response_model=MonthSummary,
    description="Q5. Money in and out for one month. Month boundaries use Asia/Kuala_Lumpur (G5).",
    responses=error_responses(ACCOUNT_READ_ERRORS),
)
async def query_summary(
    account_id: UUID, month: Annotated[str, Query(pattern=MONTH_PATTERN)]
) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}/export.csv",
    response_class=CsvResponse,
    description=(
        "Q6. CSV export, up to 10,000 rows. When truncated, the file ends with the comment line "
        "'# truncated at 10000 rows' (G6)."
    ),
    responses={200: {"description": "CSV file."}, **error_responses(ACCOUNT_READ_ERRORS, json_route=False)},
)
async def query_export(
    account_id: UUID,
    from_: Annotated[date, Query(alias="from")],
    to: Annotated[date, Query()],
) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}/recipients",
    response_model=RecipientList,
    description="Q7. Most recent distinct recipients.",
    responses=error_responses(ACCOUNT_READ_ERRORS),
)
async def query_recipients(
    account_id: UUID, limit: Annotated[int, Query(ge=1, le=10)] = 5
) -> JSONResponse:
    return not_implemented()


# ---- Notification Service ----------------------------------------------------
notifications = APIRouter(prefix="/api/notifications", tags=["notifications"])


@notifications.get(
    "",
    response_model=NotificationPage,
    description="N2. Notifications for one account, newest first, with unread_count (G3).",
    responses=error_responses(READ_ERRORS),
)
async def list_notifications(
    account_id: UUID, limit: Limit20 = 20, cursor: str | None = None
) -> JSONResponse:
    return not_implemented()


@notifications.post(
    "/read",
    response_model=MarkReadResult,
    description="N3. Mark read every notification up to and including up_to_id.",
    responses=error_responses(READ_ERRORS),
)
async def mark_read(body: MarkReadRequest) -> JSONResponse:
    return not_implemented()


# ---- Load Generator and status -----------------------------------------------
system = APIRouter(prefix="/api", tags=["status"])


@system.get(
    "/loadgen/status",
    response_model=LoadgenStatus,
    description="L1. Run state from memory. Never touches a database (G8).",
    responses=error_responses({}),
)
async def loadgen_status() -> JSONResponse:
    return not_implemented()


@system.get(
    "/status/{service}",
    response_model=ServiceStatus,
    description=(
        "S1. Each service serves its own exact path (G9) and checks its database. "
        "A down database is reported as db_reachable false with 200."
    ),
    responses=error_responses({422: [E.VALIDATION_ERROR]}),
)
async def service_status(service: ServiceName) -> JSONResponse:
    return not_implemented()


# ---- Experiment Control API (demo console, plan v1.1 Sections 4.5 and 5.2) ----------
# Served by demo-control, not the wallet services. Errors use the shared envelope with the
# DEMO_* codes (ruling of 7 Dec 2026). A missing or malformed X-Demo-Key is a 422.
demo_router = APIRouter(prefix="/api/demo", tags=["demo"])

# Critical: the key travels only in this header, never in a URL (plan 5.2 rule 1).
DemoKey = Annotated[str, Header(alias="X-Demo-Key", description="Demo key. Compared in constant time.")]

_KEYED_ERRORS: dict[int, list[ErrorCode]] = {
    401: [E.DEMO_BAD_KEY],
    422: [E.VALIDATION_ERROR],
    429: [E.DEMO_RATE_LIMITED],
}


@demo_router.get(
    "/status",
    response_model=DemoStatus,
    description="Phase, milestones and the last report. No key. Polled every second by /demo.",
    responses=error_responses({}),
)
async def demo_status() -> JSONResponse:
    return not_implemented()


@demo_router.get(
    "/live",
    response_model=LiveFeed,
    description=(
        "Live feed from the API's cache. Seconds with t_s greater than after_s; without after_s, every "
        "second so far. 404 DEMO_NOT_RUNNING unless a demo run is between warming_up and reporting."
    ),
    responses=error_responses({404: [E.DEMO_NOT_RUNNING], 422: [E.VALIDATION_ERROR]}),
)
async def demo_live(after_s: Annotated[int | None, Query()] = None) -> JSONResponse:
    return not_implemented()


@demo_router.get(
    "/auth",
    status_code=204,
    response_class=Response,
    description="Checks the demo key. 204 when it is right.",
    responses=error_responses(_KEYED_ERRORS),
)
async def demo_auth(x_demo_key: DemoKey) -> JSONResponse:
    return not_implemented()


@demo_router.post(
    "/runs",
    status_code=202,
    response_model=DemoStatus,
    description="Starts a demo run. One at a time; the arm is fixed here.",
    responses=error_responses({**_KEYED_ERRORS, 409: [E.DEMO_BUSY], 503: [E.DEMO_BLOCKED]}),
)
async def demo_start(body: DemoStartRequest, x_demo_key: DemoKey) -> JSONResponse:
    return not_implemented()


@demo_router.post(
    "/runs/current/fault",
    status_code=202,
    response_model=DemoStatus,
    description="Injects the fault. Works once, only in fault_armed.",
    responses=error_responses({**_KEYED_ERRORS, 409: [E.DEMO_WRONG_PHASE]}),
)
async def demo_fault(x_demo_key: DemoKey) -> JSONResponse:
    return not_implemented()


@demo_router.post(
    "/runs/current/abort",
    status_code=202,
    response_model=DemoStatus,
    description="Aborts the run. 409 DEMO_NOT_RUNNING when idle, blocked or already resetting.",
    responses=error_responses({**_KEYED_ERRORS, 409: [E.DEMO_NOT_RUNNING]}),
)
async def demo_abort(x_demo_key: DemoKey) -> JSONResponse:
    return not_implemented()


@demo_router.post(
    "/runs/current/decision",
    status_code=202,
    response_model=DemoStatus,
    description=(
        "Approves or declines the recommend arm's pending recommendation (D608, D609). Works once, "
        "only while a recommendation is pending and before its deadline; else 409 DEMO_WRONG_PHASE."
    ),
    responses=error_responses({**_KEYED_ERRORS, 409: [E.DEMO_WRONG_PHASE]}),
)
async def demo_decision(body: DemoDecisionRequest, x_demo_key: DemoKey) -> JSONResponse:
    return not_implemented()


# Recorded runs: static files in frontend/public/ghosts/, outside /api (plan 4.5 item 1).
ghosts_router = APIRouter(tags=["demo"])


@ghosts_router.get(
    "/ghosts/{ghost_id}.json",
    response_model=GhostRun,
    description="A recorded evaluation run, aligned at injection. Served as a static file.",
    responses=error_responses({422: [E.VALIDATION_ERROR]}),
)
async def ghost_run(ghost_id: str) -> JSONResponse:
    return not_implemented()


for router in (accounts, transactions, query, notifications, system, demo_router, ghosts_router):
    app.include_router(router)
