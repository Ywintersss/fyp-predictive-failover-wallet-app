# Project rules

Prototype wallet for a final year project on proactive database failover. The brief is `docs/CC_KICKOFF.md`. The running log starts at `docs/dev-notes/IMPLEMENTATION_NOTES.md` (current state and an index). Entries live in one file per checkpoint (`docs/dev-notes/checkpoint-a.md`, `checkpoint-b.md`, ...); new entries go in the file for the phase in progress.

## Standing rules (copied from `docs/CC_KICKOFF.md` Section 3)

1. **Money is a decimal string everywhere.** Never convert money to a JavaScript `number` or a Python `float`. Frontend comparisons use integer sen with `BigInt`.
2. **No automatic retries** on any request, in any layer. TanStack Query runs with `retry: false`. No retry wrappers, no retry middleware.
3. **Fixed timeouts.** UI requests: 5s. Service to service: 2s. Database connect: 2s, `statement_timeout`: 3s.
4. **API types are generated, never written by hand.** Frontend types come from `contract/openapi.json` through `openapi-typescript`.
5. **Styling uses semantic tokens only.** No raw hex outside `frontend/src/styles/tokens.css`. No Tailwind `dark:` variants.
6. **Exact version pins.** No `^` or `~` in `package.json`. Python dependencies pinned with `==`. A new dependency needs a log entry (Section 9) before it is added.
7. **Spec files are read-only for you.** Changes to `DESIGN.md`, `SCREENS.md` or this brief go through a spec change request.
8. **Anything that could touch measurement** (timeouts, retries, connection pooling, the workload, the Load Generator, anything on the write path) is logged as a deviation candidate and flagged in the next checkpoint report.
9. **Prose in docs has no em dashes** and avoids filler. Plain sentences, short paragraphs.
10. **One commit per numbered step**, with a message that names the phase and step, for example `phase-b/4: add tokens.css and Tailwind mapping`.

## Layout

- `contract/`: Python package. Pydantic models, stub FastAPI app, generated `openapi.json`. See `contract/CLAUDE.md`.
- `frontend/`: React 19 + Vite + TanStack Query. Types generated from `contract/openapi.json`. See `frontend/CLAUDE.md`.
- `services/`: uv project for the real services and `db-init`, depending on `../contract`. Built from `docs/briefs/CC_Brief_P4_S3_Backend.md`, which supersedes `docs/CC_KICKOFF.md` Section 10, items 1 and 2 (real services and database code are in scope).
- `docs/`: briefs (`docs/briefs/`), checkpoint reports (`docs/checkpoints/`) and dev notes.

A contract change flows one way: edit models, then `uv run python scripts/export_openapi.py` in `contract/`, then `npm run gen:api` in `frontend/`. Commit both generated files with the change.

## Environment

- Python commands use `python`, not `python3`. Python tooling runs through `uv`.
- Node 24 LTS through fnm, pinned by `.nvmrc` (CC-023). Run Node commands in a shell where fnm is active.
