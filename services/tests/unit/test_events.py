import json
import uuid

import pytest
from prometheus_client import REGISTRY

from wallet_services import context, events


def _dropped() -> float:
    return REGISTRY.get_sample_value("wallet_events_dropped_total") or 0.0


def test_emit_writes_one_envelope_line(capsys: pytest.CaptureFixture[str]) -> None:
    events.set_service("transaction")
    request_id = uuid.uuid4()
    with context.request_scope(request_id=request_id, run_id="r-20261104T010203Z-abcd"):
        events.emit("transfer.rejected", code="INSUFFICIENT_FUNDS")
    lines = capsys.readouterr().out.splitlines()
    assert len(lines) == 1
    line = json.loads(lines[0])
    assert line["event_type"] == "transfer.rejected"
    assert line["service"] == "transaction"
    assert line["request_id"] == str(request_id)
    assert line["run_id"] == "r-20261104T010203Z-abcd"
    assert line["attrs"] == {"code": "INSUFFICIENT_FUNDS"}


def test_emit_outside_a_request_has_null_ids(capsys: pytest.CaptureFixture[str]) -> None:
    events.set_service("db-init")
    events.emit("init.completed", roles_created=0)
    line = json.loads(capsys.readouterr().out)
    assert line["run_id"] is None and line["request_id"] is None


def test_emit_with_invalid_event_type_never_raises(capsys: pytest.CaptureFixture[str]) -> None:
    before = _dropped()
    events.emit("Not A Valid Type")
    captured = capsys.readouterr()
    assert captured.out == ""
    err_lines = captured.err.splitlines()
    assert len(err_lines) == 1
    assert "Not A Valid Type" in err_lines[0] and "ValidationError" in err_lines[0]
    assert _dropped() == before + 1


def test_emit_with_unserialisable_attr_never_raises(capsys: pytest.CaptureFixture[str]) -> None:
    before = _dropped()
    events.emit("transfer.failed", bad=object())
    assert capsys.readouterr().out == ""
    assert _dropped() == before + 1


def test_emit_survives_a_broken_stdout(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def boom(_text: str) -> None:
        raise OSError("stdout closed")

    monkeypatch.setattr(events, "_write_stdout", boom)
    before = _dropped()
    events.emit("service.started")
    assert "OSError" in capsys.readouterr().err
    assert _dropped() == before + 1
