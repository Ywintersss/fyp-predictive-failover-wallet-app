"""Models for the demo console (plan v1.1 Sections 4.2 to 4.4)."""

import subprocess
import sys
import typing
from datetime import UTC, datetime
from typing import Any

import pytest
from pydantic import BaseModel, ValidationError

from wallet_contract.models import demo, ghost, live
from wallet_contract.models.demo import (
    DemoArm,
    DemoPhase,
    DemoReport,
    DemoScenario,
    DemoStartRequest,
    DemoStatus,
    Milestone,
    MilestoneKind,
)
from wallet_contract.models.ghost import Figure, GhostMilestone, GhostRun, GhostSecond
from wallet_contract.models.live import LiveFeed, LiveSample, LiveSecond

AT = datetime(2026, 12, 8, 9, 0, tzinfo=UTC).isoformat()
RUN_ID = "r-20261208T090000Z-a3f9"


def _values(alias: object) -> set[str]:
    return set(typing.get_args(alias))


# --- the closed value lists --------------------------------------------------


def test_arm_and_scenario_values() -> None:
    assert _values(DemoArm) == {"reactive", "proactive"}
    assert _values(DemoScenario) == {"slow-then-crash", "slow-recovers"}


def test_phase_values() -> None:
    assert _values(DemoPhase) == {
        "idle", "preparing", "warming_up", "fault_armed", "observing", "reporting", "resetting", "blocked",
    }


def test_milestone_kind_values() -> None:
    assert _values(MilestoneKind) == {
        "load_started", "fault_ready", "fault_pressed", "fault_injected", "act", "primary_frozen",
        "promotion", "first_failed_write", "first_ack_after_promotion", "window_closed", "load_stopped",
    }


def test_no_demo_error_model() -> None:
    # Ruling of 7 Dec: the demo routes use the standard ErrorEnvelope with DEMO_* codes.
    assert not hasattr(demo, "DemoError")


# --- live.py -----------------------------------------------------------------

_SECOND = {"t_s": 12, "transfers_ok": 34, "transfers_failed": 1, "reads_ok": 15, "reads_failed": 0}
_SAMPLE = {"t_s": 12.345, "op": "transfer", "outcome": "ack", "latency_ms": 8.2}


def _feed(**overrides: Any) -> dict[str, Any]:
    return {
        "run_id": RUN_ID, "mode": "demo", "seconds": [_SECOND], "samples": [_SAMPLE],
        "totals": _SECOND, "checked_at": AT, **overrides,
    }


def test_live_feed_valid() -> None:
    feed = LiveFeed.model_validate(_feed())
    assert feed.seconds[0].transfers_ok == 34
    assert feed.samples[0].outcome == "ack"


def test_live_sample_outcomes_copy_the_load_generator() -> None:
    for outcome in ("ack", "rejected", "server_error", "timeout", "conn_error"):
        LiveSample.model_validate({**_SAMPLE, "outcome": outcome})
    with pytest.raises(ValidationError):
        LiveSample.model_validate({**_SAMPLE, "outcome": "ok"})


def test_live_sample_ops_and_null_latency() -> None:
    sample = LiveSample.model_validate({**_SAMPLE, "op": "balance_read", "outcome": "timeout", "latency_ms": None})
    assert sample.latency_ms is None
    with pytest.raises(ValidationError):
        LiveSample.model_validate({**_SAMPLE, "op": "topup"})


def test_live_feed_mode_is_demo_only() -> None:
    with pytest.raises(ValidationError):
        LiveFeed.model_validate(_feed(mode="evaluation"))


def test_live_second_needs_whole_seconds() -> None:
    with pytest.raises(ValidationError):
        LiveSecond.model_validate({**_SECOND, "t_s": 1.5})


# --- demo.py -----------------------------------------------------------------

_REPORT = {
    "run_id": RUN_ID, "arm": "proactive", "scenario": "slow-then-crash", "theta": 0.25,
    "outcome": "failover", "injected_at": AT, "window_s": 83.041, "failed_transfers": 107,
    "first_failed_at": AT, "first_ack_after_promotion_at": None, "mttr_estimate_s": 2.9,
    "promoted_member": "patroni-1", "basis": "live_estimate",
}


def _status(**overrides: Any) -> dict[str, Any]:
    return {
        "run_id": None, "phase": "idle", "phase_since": AT, "arm": None, "scenario": None, "theta": None,
        "fault_enabled": False, "fault_deadline": None, "milestones": [], "end_reason": None,
        "message": None, "report": None, "checked_at": AT, **overrides,
    }


def test_start_request_valid() -> None:
    body = DemoStartRequest.model_validate({"arm": "reactive", "scenario": "slow-recovers"})
    assert body.arm == "reactive"


def test_start_request_refuses_extra_fields() -> None:
    # Nothing from the request may reach a shell except arm and scenario (plan 5.2 rule 2).
    with pytest.raises(ValidationError):
        DemoStartRequest.model_validate({"arm": "reactive", "scenario": "slow-recovers", "theta": 0.1})


@pytest.mark.parametrize("body", [{"arm": "both", "scenario": "slow-recovers"}, {"arm": "reactive", "scenario": "x"}])
def test_start_request_refuses_unknown_values(body: dict[str, str]) -> None:
    with pytest.raises(ValidationError):
        DemoStartRequest.model_validate(body)


def test_milestone_before_injection_is_unknown() -> None:
    assert Milestone.model_validate({"kind": "load_started", "at": AT, "t_inj_s": None}).t_inj_s is None
    assert Milestone.model_validate({"kind": "act", "at": AT, "t_inj_s": -3.5}).t_inj_s == -3.5


def test_report_valid_and_closed_lists() -> None:
    DemoReport.model_validate(_REPORT)
    for field, bad in (("outcome", "recovered"), ("basis", "analysis"), ("arm", "both")):
        with pytest.raises(ValidationError):
            DemoReport.model_validate({**_REPORT, field: bad})


def test_status_idle_and_running() -> None:
    assert DemoStatus.model_validate(_status()).phase == "idle"
    running = DemoStatus.model_validate(
        _status(
            run_id=RUN_ID, phase="fault_armed", arm="proactive", scenario="slow-then-crash", theta=0.25,
            fault_enabled=True, fault_deadline=AT,
            milestones=[{"kind": "fault_ready", "at": AT, "t_inj_s": None}], report=_REPORT,
        )
    )
    assert running.milestones[0].kind == "fault_ready"
    assert running.report is not None and running.report.failed_transfers == 107


@pytest.mark.parametrize("field, bad", [("phase", "paused"), ("end_reason", "crashed")])
def test_status_refuses_unknown_values(field: str, bad: str) -> None:
    with pytest.raises(ValidationError):
        DemoStatus.model_validate(_status(**{field: bad}))


def test_status_end_reasons() -> None:
    for reason in ("completed", "aborted", "gate_failed", "error"):
        DemoStatus.model_validate(_status(end_reason=reason))


# --- ghost.py ----------------------------------------------------------------

_FIGURE = {"label": "MTTR", "value": 19.46, "unit": "s", "n": 5, "stat": "mean", "source": "results pack Section 2"}


def _ghost(**overrides: Any) -> dict[str, Any]:
    return {
        "ghost_id": "slow-then-crash-reactive", "source_run_id": "r-20261201T153113Z-038d",
        "scenario": "slow-then-crash", "arm": "reactive", "theta": None, "params_id": "eks-cal-1",
        "aligned_at": "injection",
        "seconds": [{"t_inj_s": -60, "transfers_ok": 35, "transfers_failed": 0}],
        "milestones": [{"kind": "fault_injected", "t_inj_s": 0.0}, {"kind": "promotion", "t_inj_s": 18.2}],
        "run_figures": [{**_FIGURE, "value": 19.277, "n": 1, "stat": "single_run", "source": "analysis.json"}],
        "pack_figures": [_FIGURE], "source_sha256": "0" * 64, **overrides,
    }


def test_ghost_run_valid() -> None:
    run = GhostRun.model_validate(_ghost())
    assert run.seconds[0].t_inj_s == -60
    assert run.milestones[1].kind == "promotion"


@pytest.mark.parametrize("field, bad", [("params_id", "eks-cal-2"), ("aligned_at", "start"), ("arm", "both")])
def test_ghost_run_refuses_other_values(field: str, bad: str) -> None:
    with pytest.raises(ValidationError):
        GhostRun.model_validate(_ghost(**{field: bad}))


def test_figure_stats() -> None:
    for stat in ("mean", "median", "single_run", "count", "rate"):
        Figure.model_validate({**_FIGURE, "stat": stat})
    with pytest.raises(ValidationError):
        Figure.model_validate({**_FIGURE, "stat": "range"})


def test_ghost_milestone_and_second_shapes() -> None:
    with pytest.raises(ValidationError):
        GhostMilestone.model_validate({"kind": "lunch", "t_inj_s": 1.0})
    with pytest.raises(ValidationError):
        GhostSecond.model_validate({"t_inj_s": 0.5, "transfers_ok": 1, "transfers_failed": 0})


# --- module rules --------------------------------------------------------------

ALL_MODELS: list[type[BaseModel]] = [
    LiveSecond, LiveSample, LiveFeed, DemoStartRequest, Milestone, DemoReport, DemoStatus,
    Figure, GhostSecond, GhostMilestone, GhostRun,
]


def test_only_the_start_request_forbids_extra_fields() -> None:
    forbidding = {m.__name__ for m in ALL_MODELS if m.model_config.get("extra") == "forbid"}
    assert forbidding == {"DemoStartRequest"}


def test_modules_import_without_fastapi() -> None:
    # Plan 4.5 item 2: the Load Generator and the Control API import these without the app.
    code = (
        "import sys\n"
        "import wallet_contract.models.live, wallet_contract.models.demo, wallet_contract.models.ghost\n"
        "print('fastapi' in sys.modules, 'wallet_contract.app' in sys.modules)\n"
    )
    out = subprocess.run([sys.executable, "-I", "-c", code], capture_output=True, text=True, check=True)
    assert out.stdout.strip() == "False False"


def test_modules_are_the_ones_named_in_the_plan() -> None:
    assert {live.__name__, demo.__name__, ghost.__name__} == {
        "wallet_contract.models.live", "wallet_contract.models.demo", "wallet_contract.models.ghost",
    }
