import json
import os
import subprocess
import sys
from pathlib import Path

CONTRACT_DIR = Path(__file__).resolve().parent.parent
SCRIPT = CONTRACT_DIR / "scripts" / "export_openapi.py"
COMMITTED = CONTRACT_DIR / "openapi.json"


def _export(output: Path, hash_seed: str) -> bytes:
    env = {**os.environ, "PYTHONHASHSEED": hash_seed}
    subprocess.run(
        [sys.executable, str(SCRIPT), "--output", str(output)],
        cwd=CONTRACT_DIR,
        env=env,
        check=True,
        capture_output=True,
    )
    return output.read_bytes()


def test_two_runs_give_identical_bytes(tmp_path: Path) -> None:
    first = _export(tmp_path / "a.json", "1")
    second = _export(tmp_path / "b.json", "2")
    assert first == second


def test_output_is_sorted_lf_json(tmp_path: Path) -> None:
    raw = _export(tmp_path / "spec.json", "0")
    assert b"\r" not in raw
    assert raw.endswith(b"}\n")
    text = raw.decode("utf-8")
    spec = json.loads(text)
    assert text == json.dumps(spec, sort_keys=True, indent=2, ensure_ascii=False) + "\n"


def test_committed_spec_is_up_to_date(tmp_path: Path) -> None:
    fresh = _export(tmp_path / "fresh.json", "0")
    assert COMMITTED.read_bytes() == fresh, "run: uv run python scripts/export_openapi.py"
