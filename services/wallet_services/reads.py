"""Reads shared by more than one service: one transaction with names (T3 on the primary, Q4 on a replica).

Each statement starts with a `/* tag */` comment, which names it in server logs and lets the
unit tests' fake connection answer it.
"""

from typing import Any, Final
from uuid import UUID

from wallet_contract.models.transactions import Transaction

# README rule 14: names are joined at query time, never stored on the row. from_name is null for a top-up.
TRANSACTION: Final = """/* transaction */
SELECT t.id, t.kind, t.from_account_id, f.owner_name AS from_name, t.to_account_id, a.owner_name AS to_name,
       t.amount, t.reference, t.created_at
FROM transactions t
LEFT JOIN accounts f ON f.id = t.from_account_id
JOIN accounts a ON a.id = t.to_account_id
WHERE t.id = $1
"""

ACCOUNT_EXISTS: Final = "/* account-exists */ SELECT EXISTS (SELECT 1 FROM accounts WHERE id = $1)"


def transaction_from_row(row: Any) -> Transaction:
    return Transaction(
        id=row["id"],
        kind=row["kind"],
        from_account_id=row["from_account_id"],
        from_name=row["from_name"],
        to_account_id=row["to_account_id"],
        to_name=row["to_name"],
        amount=row["amount"],
        reference=row["reference"],
        created_at=row["created_at"],
    )


async def read_transaction(conn: Any, transaction_id: UUID) -> Transaction | None:
    row = await conn.fetchrow(TRANSACTION, transaction_id)
    return transaction_from_row(row) if row is not None else None


async def account_exists(conn: Any, account_id: UUID) -> bool:
    return bool(await conn.fetchval(ACCOUNT_EXISTS, account_id))
