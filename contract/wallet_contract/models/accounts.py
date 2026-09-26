"""Account Service models: A1, A2. Q2 also returns `Account`."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

from wallet_contract.idempotency import ACCOUNT_ID_NOTE, ClientId
from wallet_contract.money import MoneyOut

OwnerName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class AccountCreate(BaseModel):
    """A1 request body."""

    model_config = ConfigDict(extra="forbid")

    id: ClientId | None = Field(default=None, description=ACCOUNT_ID_NOTE)
    owner_name: OwnerName
    currency: Literal["MYR"] = "MYR"


class Account(BaseModel):
    """A1 and A2 response (primary), Q2 response (replica)."""

    id: UUID
    owner_name: str
    currency: Literal["MYR"]
    balance: MoneyOut
    created_at: AwareDatetime
    updated_at: AwareDatetime = Field(description="Last balance change. Read-your-writes compares this value.")
