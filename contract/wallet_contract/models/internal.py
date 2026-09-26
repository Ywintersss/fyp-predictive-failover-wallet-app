"""N1: POST /internal/notifications, called by the Transaction Service after it
has returned 201. Excluded from the public OpenAPI file. The call uses a 2s
timeout, no retry, and a failure only increments notifications_dropped_total.
"""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from wallet_contract.money import MoneyOut

N1_PATH = "/internal/notifications"


class NotificationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    transaction_id: UUID
    account_id: UUID = Field(description="The account that receives the notification.")
    message: str = Field(min_length=1, max_length=280)
    amount: MoneyOut
