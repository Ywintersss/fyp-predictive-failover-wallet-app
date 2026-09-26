"""L1 model. The Load Generator answers from memory and never touches a database (G8)."""

from enum import StrEnum

from pydantic import AwareDatetime, BaseModel


class RunState(StrEnum):
    IDLE = "idle"
    RUNNING = "running"


class LoadgenStatus(BaseModel):
    state: RunState
    run_id: str | None
    ends_at: AwareDatetime | None
    checked_at: AwareDatetime
