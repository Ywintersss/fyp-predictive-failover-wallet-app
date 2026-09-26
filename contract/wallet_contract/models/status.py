"""S1 model (G7). Served at GET /api/status/{service} (G9)."""

from enum import StrEnum

from pydantic import AwareDatetime, BaseModel, Field


class ServiceName(StrEnum):
    ACCOUNT = "account"
    TRANSACTION = "transaction"
    QUERY = "query"
    NOTIFICATION = "notification"


class DbRole(StrEnum):
    PRIMARY = "primary"
    REPLICA = "replica"
    UNKNOWN = "unknown"


class ServiceStatus(BaseModel):
    service: ServiceName
    db_reachable: bool
    db_role: DbRole
    latency_ms: int | None = Field(ge=0, description="Null when the database did not answer.")
    checked_at: AwareDatetime
