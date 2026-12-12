"""Experiment Control API models (plan v1.1 Section 4.3).

Errors use the shared ErrorEnvelope with the DEMO_* codes in errors.py (ruling of 7 Dec 2026),
so there is no demo-specific error model. Imports only pydantic and the standard library.
"""

from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict

DemoArm = Literal["reactive", "proactive", "recommend"]  # recommend: v0.6.0 (D608)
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
    "recommended",  # v0.6.0 (D608): the evaluation that reached theta on the recommend arm
]
RecommendationState = Literal["pending", "approved", "declined", "expired", "too_late"]


class DemoStartRequest(BaseModel):
    # Critical: one of the two demo models that refuse extras (with DemoDecisionRequest).
    # Nothing but arm and scenario, each from its closed list, may reach demo-run.sh
    # (plan 5.2 rule 2).
    model_config = ConfigDict(extra="forbid")

    arm: DemoArm
    scenario: DemoScenario


class DemoDecisionRequest(BaseModel):
    # Critical: the other demo model that refuses extras. Only the decision itself reaches
    # the run folder's decision file (D608, D609).
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approve", "decline"]


class Recommendation(BaseModel):
    """The recommend arm's one recommendation per run (D608, D609). No cross-field rules here."""

    raised_at: AwareDatetime  # wall time of the evaluation that reached theta
    offered_at: AwareDatetime | None  # window opened; null for too_late
    score: float
    theta: float
    deadline: AwareDatetime | None  # min(offered_at + 15 s, injection + 35 s); null for too_late
    state: RecommendationState
    decided_at: AwareDatetime | None  # decision seen; null unless approved or declined
    switchover: Literal["ok", "failed"] | None  # approved only; null while it runs


class Milestone(BaseModel):
    kind: MilestoneKind
    at: AwareDatetime
    t_inj_s: float | None  # seconds from injection; negative before it; null until injection is known


class DemoReport(BaseModel):
    run_id: str
    arm: DemoArm
    scenario: DemoScenario
    theta: float | None  # 0.25 for proactive and recommend, null for reactive (log mode at 1.0)
    outcome: Literal["failover", "false_failover", "no_failover"]
    injected_at: AwareDatetime
    window_s: float  # 83.041
    failed_transfers: int  # inside the window
    first_failed_at: AwareDatetime | None
    first_ack_after_promotion_at: AwareDatetime | None
    mttr_estimate_s: float | None
    promoted_member: str | None
    basis: Literal["live_estimate"]
    recommendation: Recommendation | None = None  # v0.6.0: the final one, recommend arm only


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
    recommendation: Recommendation | None = None  # v0.6.0: the current one, recommend arm only
