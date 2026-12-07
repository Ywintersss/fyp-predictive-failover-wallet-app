"""L1 model. The Load Generator answers from memory and never touches a database (G8)."""

from enum import StrEnum

from pydantic import AwareDatetime, BaseModel


class RunState(StrEnum):
    IDLE = "idle"
    RUNNING = "running"


class RunMode(StrEnum):
    EVALUATION = "evaluation"
    DEMO = "demo"


class LoadgenStatus(BaseModel):
    state: RunState
    run_id: str | None
    ends_at: AwareDatetime | None
    checked_at: AwareDatetime
    # Critical (D368): null while idle. Missing or null while running means evaluation, so a
    # Load Generator on contract 0.3.0 still freezes the wallet. Only "demo" unfreezes it.
    mode: RunMode | None = None
