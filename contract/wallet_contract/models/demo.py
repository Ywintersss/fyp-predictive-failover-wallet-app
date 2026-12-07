"""Experiment Control API models (plan v1.1 Section 4.3).

Errors use the shared ErrorEnvelope with the DEMO_* codes in errors.py (ruling of 7 Dec 2026),
so there is no demo-specific error model. Imports only pydantic and the standard library.
"""

from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict

DemoArm = Literal["reactive", "proactive"]
DemoScenario = Literal["slow-then-crash", "slow-recovers"]
DemoPhase = Literal[
    "idle", "preparing", "warming_up", "fault_armed", "observing", "reporting", "resetting", "blocked"
]
MilestoneKind = Literal[
    "load_started",
    "fault_ready",
    "fault_pressed",
    "fault_injected",
    "act",
    "primary_frozen",
    "promotion",
    "first_failed_write",
    "first_ack_after_promotion",
    "window_closed",
    "load_stopped",
]


class DemoStartRequest(BaseModel):
    # Critical: the only demo model that refuses extras. Nothing but arm and scenario,
    # each from its closed list, may reach demo-run.sh (plan 5.2 rule 2).
    model_config = ConfigDict(extra="forbid")

    arm: DemoArm
    scenario: DemoScenario


class Milestone(BaseModel):
    kind: MilestoneKind
    at: AwareDatetime
    t_inj_s: float | None  # seconds from injection; negative before it; null until injection is known


class DemoReport(BaseModel):
    run_id: str
    arm: DemoArm
    scenario: DemoScenario
    theta: float | None  # 0.25 for proactive, null for reactive (log mode at 1.0)
    outcome: Literal["failover", "false_failover", "no_failover"]
    injected_at: AwareDatetime
    window_s: float  # 83.041
    failed_transfers: int  # inside the window
    first_failed_at: AwareDatetime | None
    first_ack_after_promotion_at: AwareDatetime | None
    mttr_estimate_s: float | None
    promoted_member: str | None
    basis: Literal["live_estimate"]


class DemoStatus(BaseModel):
    run_id: str | None
    phase: DemoPhase
    phase_since: AwareDatetime
    arm: DemoArm | None
    scenario: DemoScenario | None
    theta: float | None
    fault_enabled: bool
    fault_deadline: AwareDatetime | None  # auto-abort if Inject fault is not pressed by then
    milestones: list[Milestone]
    end_reason: Literal["completed", "aborted", "gate_failed", "error"] | None
    message: str | None
    report: DemoReport | None  # the last finished run, kept until the next Start
    checked_at: AwareDatetime
