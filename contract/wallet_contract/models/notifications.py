"""Notification Service public models: N2, N3."""

from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from wallet_contract.money import MoneyOut
from wallet_contract.pagination import Page


class Notification(BaseModel):
    id: UUID
    account_id: UUID
    transaction_id: UUID
    message: str
    amount: MoneyOut
    read: bool
    created_at: AwareDatetime


class NotificationPage(Page[Notification]):
    """N2 response. Newest first. `unread_count` added by G3."""

    unread_count: int = Field(ge=0)


class MarkReadRequest(BaseModel):
    """N3 body. Marks read every notification for the account created at or before `up_to_id` (CC-016)."""

    model_config = ConfigDict(extra="forbid")

    account_id: UUID
    up_to_id: UUID


class MarkReadResult(BaseModel):
    account_id: UUID
    unread_count: int = Field(ge=0)
