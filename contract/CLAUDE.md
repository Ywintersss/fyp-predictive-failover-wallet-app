# Contract

Rules for the wire format and the real services are in `README.md`. Read it before changing a model.

## Commands (run from `contract/`)

```bash
uv sync
uv run pytest
uv run python scripts/export_openapi.py   # rewrite openapi.json
```

## Gotchas

- `tests/test_export.py` fails if the committed `openapi.json` is stale. Regenerate and commit it with the model change, then run `npm run gen:api` in `frontend/`.
- Error codes live in `wallet_contract/errors.py`. The frontend's `ERROR_CODES` list in `frontend/src/lib/api.ts` fails typecheck if a code is added here and not there.
- Money is `Decimal` parsed from strings (`money.py`). JSON numbers are rejected.
