"""Query Service models: Q1, Q3, Q5, Q7. All read from the replica."""

from enum import StrEnum
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field

from wallet_contract.money import MoneyOut
from wallet_contract.pagination import Page

MONTH_PATTERN = r"^[0-9]{4}-(0[1-9]|1[0-2])$"  # ASCII digits only (CC-021)


class AccountSummary(BaseModel):
    id: UUID
    owner_name: str
    currency: Literal["MYR"]


class AccountSummaryPage(Page[AccountSummary]):
    """Q1 response."""


class HistoryDirection(StrEnum):
    SENT = "sent"
    RECEIVED = "received"
    TOPUP = "topup"


class DirectionFilter(StrEnum):
    """Q3 `direction` query value. Omitted means all rows. `in` is received transfers plus top-ups; `out` is sent transfers (CC-025)."""

    IN = "in"
    OUT = "out"


class HistoryRow(BaseModel):
    """One Q3 row, from the point of view of the requested account (G2)."""

    id: UUID
    direction: HistoryDirection
    counterparty_id: UUID | None = Field(description="Null for a top-up.")
    counterparty_name: str | None = Field(description="Null for a top-up.")
    amount: MoneyOut
    reference: str | None
    created_at: AwareDatetime


class HistoryPage(Page[HistoryRow]):
    """Q3 response."""


class MonthSummary(BaseModel):
    """Q5 response. Month boundaries are computed in Asia/Kuala_Lumpur (G5)."""

    account_id: UUID
    month: str = Field(pattern=MONTH_PATTERN, examples=["2026-09"])
    money_in: MoneyOut = Field(description="Received transfers plus top-ups in the month (CC-025).")
    money_out: MoneyOut = Field(description="Sent transfers in the month.")
    time_zone: Literal["Asia/Kuala_Lumpur"] = "Asia/Kuala_Lumpur"


class Recipient(BaseModel):
    account_id: UUID
    owner_name: str
    last_sent_at: AwareDatetime


class RecipientList(BaseModel):
    """Q7 response. Most recent first, not paginated."""

    items: list[Recipient]
