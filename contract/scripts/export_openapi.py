"""Write the public OpenAPI contract to contract/openapi.json.

Output is byte-for-byte stable: sorted keys, 2-space indent, UTF-8, LF, one
trailing newline. Regenerating an unchanged contract leaves no git diff.
"""

import argparse
import json
import sys
from pathlib import Path

from wallet_contract.app import app

DEFAULT_OUTPUT = Path(__file__).resolve().parent.parent / "openapi.json"


def build_spec_text() -> str:
    return json.dumps(app.openapi(), sort_keys=True, indent=2, ensure_ascii=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args(argv)
    try:
        text = build_spec_text()
        # newline="\n" stops Windows from writing CRLF.
        args.output.write_text(text, encoding="utf-8", newline="\n")
    except (OSError, TypeError, ValueError) as exc:
        print(f"export failed: {exc}", file=sys.stderr)
        return 1
    print(f"wrote {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
