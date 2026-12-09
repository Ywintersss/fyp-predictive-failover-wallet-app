"""The Query Service's SQL and the reads built on it (brief 4.6, item 3). Every function runs on a
connection that is already inside the guarded read-only transaction.

Keyset pagination on (created_at, id). A page asks for `limit + 1` rows: the extra row only says
whether a next page exists. Q3 and Q6 without a direction are a UNION ALL of the two indexed
branches, not an OR: the OR plans a BitmapOr and a sort over every row of the account (CC-114).
"""

from datetime import date, datetime
from typing import Any, Final
from uuid import UUID

from wallet_contract.models.accounts import Account
from wallet_contract.models.query import (
    AccountSummary,
    AccountSummaryPage,
    DirectionFilter,
    HistoryDirection,
    HistoryPage,
    HistoryRow,
    MonthSummary,
    Recipient,
    RecipientList,
)

from wallet_services import cursor
from wallet_services.reads import account_exists

KL: Final = "Asia/Kuala_Lumpur"
EXPORT_LIMIT: Final = 10_000

Q1_FIRST: Final = """/* q1-first */
SELECT id, owner_name, currency, created_at FROM accounts ORDER BY created_at, id LIMIT $1
"""
Q1_NEXT: Final = """/* q1-next */
SELECT id, owner_name, currency, created_at FROM accounts
WHERE (created_at, id) > ($1, $2) ORDER BY created_at, id LIMIT $3
"""
# Q1 with q: a case-insensitive substring match on owner_name. strpos, not LIKE, so % and _ in
# the search text are plain characters. Kept apart from Q1 so the picker's plan never changes.
_NAME_MATCH: Final = "strpos(lower(owner_name), lower($1)) > 0"
Q1_SEARCH_FIRST: Final = f"""/* q1-search-first */
SELECT id, owner_name, currency, created_at FROM accounts
WHERE {_NAME_MATCH} ORDER BY created_at, id LIMIT $2
"""
Q1_SEARCH_NEXT: Final = f"""/* q1-search-next */
SELECT id, owner_name, currency, created_at FROM accounts
WHERE {_NAME_MATCH} AND (created_at, id) > ($2, $3) ORDER BY created_at, id LIMIT $4
"""

Q2: Final = "/* q2 */ SELECT id, owner_name, currency, balance, created_at, updated_at FROM accounts WHERE id = $1"

_COLUMNS: Final = "t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at"


def _branch(column: str, *, keyed: bool, limit: str, extra: str = "") -> str:
    """One indexed side of an account's history, newest first. Only fixed SQL text is interpolated."""
    key = " AND (t.created_at, t.id) < ($3, $4)" if keyed else ""
    return (
        f"SELECT {_COLUMNS} FROM transactions t WHERE t.{column} = $1{key}{extra} "
        f"ORDER BY t.created_at DESC, t.id DESC LIMIT {limit}"
    )


def _with_names(tag: str, page: str, limit: str) -> str:
    """Join both names to a page of rows, keeping the page's order (README rule 14)."""
    return (
        f"/* {tag} */\nSELECT h.*, f.owner_name AS from_name, a.owner_name AS to_name FROM ({page}) h\n"
        "LEFT JOIN accounts f ON f.id = h.from_account_id JOIN accounts a ON a.id = h.to_account_id\n"
        f"ORDER BY h.created_at DESC, h.id DESC LIMIT {limit}"
    )


def _both(*, keyed: bool, limit: str, extra: str = "") -> str:
    return (
        f"({_branch('from_account_id', keyed=keyed, limit=limit, extra=extra)}) UNION ALL "
        f"({_branch('to_account_id', keyed=keyed, limit=limit, extra=extra)})"
    )


def _q3(tag: str, direction: DirectionFilter | None, *, keyed: bool) -> str:
    if direction is None:
        page = _both(keyed=keyed, limit="$2")
    else:
        column = "to_account_id" if direction is DirectionFilter.IN else "from_account_id"
        page = _branch(column, keyed=keyed, limit="$2")
    return _with_names(tag, page, "$2")


# direction=in: received transfers and top-ups (the to side). out: sent transfers (README rule 15).
Q3: Final = {
    (None, False): _q3("q3-all", None, keyed=False),
    (None, True): _q3("q3-all-next", None, keyed=True),
    (DirectionFilter.IN, False): _q3("q3-in", DirectionFilter.IN, keyed=False),
    (DirectionFilter.IN, True): _q3("q3-in-next", DirectionFilter.IN, keyed=True),
    (DirectionFilter.OUT, False): _q3("q3-out", DirectionFilter.OUT, keyed=False),
    (DirectionFilter.OUT, True): _q3("q3-out-next", DirectionFilter.OUT, keyed=True),
}

# Month boundaries computed in SQL in Asia/Kuala_Lumpur, never in the session time zone (G5).
# money_in is the to side, so it includes top-ups (G10).
Q5: Final = f"""/* q5 */
WITH bounds AS (
  SELECT make_date($2, $3, 1)::timestamp AT TIME ZONE '{KL}' AS lo,
         (make_date($2, $3, 1) + interval '1 month')::timestamp AT TIME ZONE '{KL}' AS hi
)
SELECT EXISTS (SELECT 1 FROM accounts WHERE id = $1) AS exists,
       coalesce((SELECT sum(t.amount) FROM transactions t, bounds b
                 WHERE t.to_account_id = $1 AND t.created_at >= b.lo AND t.created_at < b.hi), 0) AS money_in,
       coalesce((SELECT sum(t.amount) FROM transactions t, bounds b
                 WHERE t.from_account_id = $1 AND t.created_at >= b.lo AND t.created_at < b.hi), 0) AS money_out
"""

# Days `from` to `to` inclusive, as Kuala Lumpur calendar days. $4 is EXPORT_LIMIT + 1.
_DAYS: Final = (
    f" AND t.created_at >= ($2::date)::timestamp AT TIME ZONE '{KL}'"
    f" AND t.created_at < ($3::date + 1)::timestamp AT TIME ZONE '{KL}'"
)
Q6: Final = _with_names("q6", _both(keyed=False, limit="$4", extra=_DAYS), "$4")

Q7: Final = """/* q7 */
SELECT r.to_account_id AS account_id, a.owner_name, r.last_sent_at
FROM (SELECT to_account_id, max(created_at) AS last_sent_at FROM transactions
      WHERE from_account_id = $1 GROUP BY to_account_id
      ORDER BY last_sent_at DESC, to_account_id LIMIT $2) r
JOIN accounts a ON a.id = r.to_account_id
ORDER BY r.last_sent_at DESC, r.to_account_id
"""


# ---- reads --------------------------------------------------------------------------------------


def _next_cursor(kind: str, rows: list[Any], limit: int) -> str | None:
    if len(rows) <= limit:
        return None
    last = rows[limit - 1]
    return cursor.encode(kind, last["created_at"], last["id"])


async def list_accounts(conn: Any, limit: int, after: tuple[datetime, UUID] | None, q: str | None = None) -> AccountSummaryPage:
    if q is None:
        rows = await (conn.fetch(Q1_FIRST, limit + 1) if after is None else conn.fetch(Q1_NEXT, *after, limit + 1))
    else:
        rows = await (conn.fetch(Q1_SEARCH_FIRST, q, limit + 1) if after is None
                      else conn.fetch(Q1_SEARCH_NEXT, q, *after, limit + 1))
    items = [AccountSummary(id=r["id"], owner_name=r["owner_name"], currency=r["currency"]) for r in rows[:limit]]
    return AccountSummaryPage(items=items, next_cursor=_next_cursor("q1", rows, limit))


async def read_account(conn: Any, account_id: UUID) -> Account | None:
    row = await conn.fetchrow(Q2, account_id)
    return Account(**dict(row)) if row is not None else None


def history_row(row: Any, account_id: UUID) -> HistoryRow:
    """One row from the point of view of `account_id` (G2)."""
    if row["kind"] == "topup":
        direction, counterparty_id, counterparty_name = HistoryDirection.TOPUP, None, None
    elif row["from_account_id"] == account_id:
        direction, counterparty_id, counterparty_name = HistoryDirection.SENT, row["to_account_id"], row["to_name"]
    else:
        direction, counterparty_id, counterparty_name = (
            HistoryDirection.RECEIVED, row["from_account_id"], row["from_name"],
        )
    return HistoryRow(
        id=row["id"], direction=direction, counterparty_id=counterparty_id, counterparty_name=counterparty_name,
        amount=row["amount"], reference=row["reference"], created_at=row["created_at"],
    )


async def history(conn: Any, account_id: UUID, direction: DirectionFilter | None, limit: int,
                  after: tuple[datetime, UUID] | None) -> HistoryPage | None:
    """None when the account does not exist. Existence is checked only for an empty page."""
    sql = Q3[(direction, after is not None)]
    rows = await (conn.fetch(sql, account_id, limit + 1) if after is None
                  else conn.fetch(sql, account_id, limit + 1, *after))
    if not rows and not await account_exists(conn, account_id):
        return None
    return HistoryPage(items=[history_row(r, account_id) for r in rows[:limit]], next_cursor=_next_cursor("q3", rows, limit))


async def summary(conn: Any, account_id: UUID, month: str) -> MonthSummary | None:
    year, month_number = (int(part) for part in month.split("-"))
    row = await conn.fetchrow(Q5, account_id, year, month_number)
    if not row["exists"]:
        return None
    return MonthSummary(account_id=account_id, month=month, money_in=row["money_in"], money_out=row["money_out"])


async def export_rows(conn: Any, account_id: UUID, first_day: date, last_day: date) -> tuple[list[HistoryRow], bool] | None:
    """Up to EXPORT_LIMIT rows, newest first, and whether more existed. None when the account does not exist."""
    rows = await conn.fetch(Q6, account_id, first_day, last_day, EXPORT_LIMIT + 1)
    if not rows and not await account_exists(conn, account_id):
        return None
    return [history_row(r, account_id) for r in rows[:EXPORT_LIMIT]], len(rows) > EXPORT_LIMIT


async def recipients(conn: Any, account_id: UUID, limit: int) -> RecipientList | None:
    rows = await conn.fetch(Q7, account_id, limit)
    if not rows and not await account_exists(conn, account_id):
        return None
    return RecipientList(items=[Recipient(**dict(r)) for r in rows])
