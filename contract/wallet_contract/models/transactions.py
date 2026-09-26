"""Transaction Service models: T1, T2, T3. Q4 also returns `Transaction`."""

from decimal import Decimal
from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field

from wallet_contract.idempotency import IDEMPOTENCY_RULE, ClientId
from wallet_contract.money import MoneyOut, PositiveMoneyIn

TOPUP_CAP = Decimal("10000.00")


def _within_topup_cap(value: Decimal) -> Decimal:
    if value > TOPUP_CAP:
        raise ValueError("top-up amount must not exceed 10000.00")
    return value


TopUpAmount = Annotated[PositiveMoneyIn, AfterValidator(_within_topup_cap)]


class TransferCreate(BaseModel):
    """T1 request body."""

    model_config = ConfigDict(extra="forbid")

    id: ClientId = Field(description=IDEMPOTENCY_RULE)
    from_account_id: UUID
    to_account_id: UUID
    amount: PositiveMoneyIn
    reference: str | None = Field(default=None, max_length=140)


class Transfer(BaseModel):
    """T1 response."""

    id: UUID
    from_account_id: UUID
    to_account_id: UUID
    amount: MoneyOut
    reference: str | None
    from_balance_after: MoneyOut
    updated_at: AwareDatetime = Field(description="The sending account's updated_at after the commit.")
    created_at: AwareDatetime


class TopUpCreate(BaseModel):
    """T2 request body."""

    model_config = ConfigDict(extra="forbid")

    id: ClientId = Field(description=IDEMPOTENCY_RULE)
    account_id: UUID
    amount: TopUpAmount


class TopUp(BaseModel):
    """T2 response. `updated_at` added by G1."""

    id: UUID
    account_id: UUID
    amount: MoneyOut
    balance_after: MoneyOut
    updated_at: AwareDatetime = Field(description="The account's updated_at after the commit.")
    created_at: AwareDatetime


class TransactionKind(StrEnum):
    TRANSFER = "transfer"
    TOPUP = "topup"


class Transaction(BaseModel):
    """T3 response (primary) and Q4 response (replica). Covers transfers and top-ups (CC-008).

    Names are joined from the accounts at query time, not stored on the row (CC-024).
    """

    id: UUID
    kind: TransactionKind
    from_account_id: UUID | None = Field(description="Null for a top-up.")
    from_name: str | None = Field(description="Sender's owner name, joined at query time. Null for a top-up.")
    to_account_id: UUID
    to_name: str = Field(description="Receiver's owner name, joined at query time.")
    amount: MoneyOut
    reference: str | None
    created_at: AwareDatetime
