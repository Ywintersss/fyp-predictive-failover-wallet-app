"""Recorded evaluation runs replayed beside a demo run (plan v1.1 Section 4.4, D361, D373).

Written offline by `fyp-analysis ghost` and served as static files under /ghosts/.
Imports only pydantic, the standard library and demo.py, never FastAPI.
"""

from typing import Literal

from pydantic import BaseModel

from wallet_contract.models.demo import DemoArm, DemoScenario, MilestoneKind


class Figure(BaseModel):
    label: str
    value: float
    unit: str
    n: int
    # Every figure names its statistic: the results pack's MTTRs are means (D373).
    stat: Literal["mean", "median", "single_run", "count", "rate"]
    source: str  # for example "results pack Section 2"


class GhostSecond(BaseModel):
    t_inj_s: int  # -60 to +90
    transfers_ok: int
    transfers_failed: int


class GhostMilestone(BaseModel):
    kind: MilestoneKind
    t_inj_s: float


class GhostRun(BaseModel):
    ghost_id: str  # for example "slow-then-crash-reactive"
    source_run_id: str
    scenario: DemoScenario
    arm: DemoArm
    theta: float | None
    params_id: Literal["eks-cal-1"]
    aligned_at: Literal["injection"]
    seconds: list[GhostSecond]
    milestones: list[GhostMilestone]
    run_figures: list[Figure]  # this run: n 1, stat single_run
    pack_figures: list[Figure]  # the results-pack figure for this scenario and arm
    source_sha256: str  # of the run's analysis.json
