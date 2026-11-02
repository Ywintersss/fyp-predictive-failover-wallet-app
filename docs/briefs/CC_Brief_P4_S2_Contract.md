# Claude Code brief: phase 4, step 2, contract additions

Repository: `fyp-predictive-failover-wallet-app` (application), at `D:\Projects\FYP\fyp-predictive-failover-wallet-app`. Claude Code runs natively on Windows through Git Bash.
Written 2 November 2026 in project chat 16. Final tags for this step: `contract-v0.2.0` and `p4-s2-contract`.
Based on the context pass in `docs/checkpoints/p4-s2-context.md`, taken at HEAD `6d25b3a`.

Read this whole brief before you change anything. Where the brief is silent, ask the user rather than guess. Where the brief and the repository disagree, stop and report it. The rules in the root `CLAUDE.md` and in `contract/CLAUDE.md` still apply. If one of them conflicts with this brief, stop and report the conflict instead of picking one.

---

## 1. What you are building and why

The project measures how long a replicated PostgreSQL cluster takes to recover after its primary fails, as seen by the application. In later steps, four wallet services (built in this repository) and a Load Generator (built in the infrastructure repository, `Ywintersss/fyp-predictive-failover`) produce two kinds of record:

1. The Load Generator writes one acknowledgement record per request. Every metric is computed from these.
2. The services print events to stdout as JSON Lines. Events explain outcomes, such as a timeout or a refused connection, and are never used to compute a metric.

The two are joined on `run_id` and `request_id`:

```
Load Generator (infra repo) --X-Run-Id, X-Request-Id--> wallet service (this repo, step 3)
        |                                                        |
  acks.jsonl (run_id, request_id)                 stdout: one EventEnvelope per line
        |________________ joined on run_id and request_id _______|
```

This step adds the shared pieces both sides need: an event envelope model, the two header names, and small helpers for run IDs and request IDs. They go in a new module, `wallet_contract/events.py`. The infrastructure repository will later install `wallet_contract` with `uv` as a Git dependency, pinned to the tag `contract-v0.2.0`, from the subdirectory `contract` (D112). The tag therefore has to install cleanly from a Git URL, not only work from the source tree on Windows.

Out of scope for this step:

1. Any service code, SQL, `db-init`, Dockerfile or CI workflow (step 3).
2. Any change to a route, to `contract/openapi.json` or to anything under `frontend/`.
3. Anything in the infrastructure repository.
4. Line endings. The context pass found that `.gitattributes` already forces LF on every file (since `979bf58`) and every tracked file is LF in the index. Do not change `.gitattributes`.

---

## 2. Hard rules

1. **`contract/openapi.json` and `frontend/src/api/schema.d.ts` must be byte-identical at the end of the step.** Do not add a route, a `Header(...)` parameter, a `response_model` or `responses` entry that uses the new models, and do not change any existing `Field(description=...)`. Do not change the `version="0.1.0"` passed to `FastAPI(...)` in `app.py` (see Section 3.4). `tests/test_export.py` proves the first file; `git diff --exit-code` proves both.
2. **Do not change any existing public model.** `ServiceName`, `LoadgenStatus`, `ErrorEnvelope` and every other model keep their fields and types. The only change to existing code is the fallback request ID in `make_error` (Section 3.3).
3. **No new dependency**, runtime or dev. Everything here needs only the standard library and `pydantic==2.13.5`, which is already pinned. Keep the exact `==` pins on `fastapi` and `pydantic`; do not relax them. If you believe a dependency is needed, stop and ask.
4. **`wallet_contract/events.py` imports only the standard library and pydantic.** It must never import `fastapi`, `starlette` or `wallet_contract.app`, directly or through another module.
5. **Never run `git add .` or `git add -A`.** Add named paths only. The untracked folder `.playwright-mcp/` holds screenshots and console logs and must never be committed.
6. **Do not push, and do not create a tag before the user approves the checkpoint.** The user pushes `main` and every tag.
7. **Never move or delete a tag once it exists.** If something must change after `contract-v0.2.0` is created, the fix becomes `0.2.1` with a new tag. `uv` records the commit a tag pointed to, so a moved tag leaves consumers silently on the old commit.
8. Do not touch `frontend/`.

---

## 3. Values fixed by the decision register

You do not have the register. These are the values it fixes for this step. Cite the decision number in the module docstring and in comments where a value comes from one, in the style the repository already uses for its own codes (G8, CC-024).

### 3.1 Event envelope (D108, final form settled 2 Nov 2026)

Model name `EventEnvelope`. Do not call it `Envelope`: the repository already uses "envelope" for the error body (`ErrorEnvelope`, `responses.py`).

`model_config = ConfigDict(extra="forbid", frozen=True)`.

| Field | Type | Default | Rule |
|---|---|---|---|
| `event_id` | UUIDv4, declared like `ClientId` in `idempotency.py` (`UUID4` with `WithJsonSchema({"type": "string", "format": "uuid"})`, CC-029) | `default_factory=uuid.uuid4` | |
| `schema_version` | `Literal[1]` | `1` | A v1 model must refuse a v2 line. When the shape changes, the version rises and a v1 model is kept for reading old files |
| `event_type` | `str` | none, required | Matches `EVENT_TYPE_PATTERN`: lowercase dotted names with at least two parts, for example `transfer.rejected`, `db.connect_timeout` |
| `emitted_at` | `AwareDatetime` | `default_factory=utc_now` | Must have a UTC offset of zero. Any other offset is **rejected**, never converted. Values with offset zero are normalised to `datetime.UTC` so they serialise with a `Z` |
| `service` | `str` | none, required | Matches `SERVICE_PATTERN`: lowercase words joined by hyphens, for example `transaction`, `loadgen`, `db-init`, `control-plane`. Do not reuse `ServiceName`: it has no `loadgen` member and it is the public S1 path parameter |
| `run_id` | `str \| None` | `None` | Matches `RUN_ID_PATTERN` when not `None` |
| `request_id` | `uuid.UUID \| None` | `None` | Serialises in the canonical hyphenated lowercase form |
| `attrs` | `dict[str, JsonValue]` | `default_factory=dict` | Only JSON-safe values, so every line parses back |

Every field gets a `Field(description=...)`, as the existing models do. Note in the class docstring that `frozen=True` stops reassigning fields but does not make the `attrs` dictionary itself immutable.

### 3.2 Constants and helpers in `events.py`

| Name | Value or behaviour | Source |
|---|---|---|
| `EVENT_SCHEMA_VERSION` | `1` (`Final`) | D108 |
| `RUN_ID_HEADER` | `"X-Run-Id"` | D110 |
| `REQUEST_ID_HEADER` | `"X-Request-Id"` | Decided 2 Nov 2026 |
| `RUN_ID_PATTERN` | `r"^r-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}$"` | D110 |
| `EVENT_TYPE_PATTERN` | `r"^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$"` | Decided 2 Nov 2026 |
| `SERVICE_PATTERN` | `r"^[a-z][a-z0-9]*(-[a-z0-9]+)*$"` | Decided 2 Nov 2026 |
| `utc_now()` | Returns `datetime.now(UTC)` | |
| `new_run_id(now=None)` | Returns `r-YYYYMMDDTHHMMSSZ-xxxx`: the UTC time (now if not given) plus four lowercase hex characters from `secrets.token_hex(2)`. Raises `ValueError` if `now` is naive or not UTC | D110 |
| `run_id_from_header(value)` | Takes `str \| None`. Returns the value if it fully matches `RUN_ID_PATTERN`, otherwise `None`. **Never raises**, whatever the input | Decided 2 Nov 2026 |
| `request_id_from_header(value)` | Takes `str \| None`. Returns a `uuid.UUID` only for the canonical 36-character hyphenated form (either case), otherwise `None`. **Never raises** | Decided 2 Nov 2026 |
| `to_json_line(event)` | Returns `event.model_dump_json()` plus one `"\n"`. The result contains exactly one newline, at the end, even when a string in `attrs` contains newlines | D111 |

Why the two header helpers never raise: a request must never fail because of a measurement header. A service builds the envelope from the helper's result, so a malformed `X-Run-Id` becomes `run_id: null` instead of an exception inside a transfer. The step 3 brief adds the matching rule to the services.

Write the patterns with `[0-9]`, never `\d` (Section 6, item 1).

### 3.3 Request IDs (decided 2 Nov 2026)

Every request ID in the system uses one format: the canonical hyphenated UUID string, for example `3f2b8c1e-4d5a-4e6f-9a7b-1c2d3e4f5a6b`.

Change the fallback in `errors.py` `make_error` from `uuid.uuid4().hex` to `str(uuid.uuid4())`. Do not change the `request_id` field's type (`str`) or its description, so `openapi.json` stays the same. A `request_id` passed in explicitly is used unchanged. Adjust `tests/test_errors.py` if it asserts the 32-character form, and say so in the report.

### 3.4 Versions and tags (decided 2 Nov 2026)

| Item | Value |
|---|---|
| Package version in `contract/pyproject.toml` | `0.2.0` (from `0.1.0`) |
| `FastAPI(version=...)` in `app.py` | Stays `"0.1.0"`. It is the HTTP API's version, and no route changes in this step. Add a comment beside it saying it is independent of the package version in `pyproject.toml` |
| Contract tag | `contract-v0.2.0`, annotated (`git tag -a`) |
| Step tag | `p4-s2-contract`, annotated |
| `schema_version` | `1`. It is the version of an event line's shape and is not tied to the package version |

### 3.5 Files and repository conventions

| Item | Value |
|---|---|
| New module | `contract/wallet_contract/events.py` |
| New tests | `contract/tests/test_events.py` |
| Type marker | `contract/wallet_contract/py.typed`, empty |
| This brief | `docs/briefs/CC_Brief_P4_S2_Contract.md` (the user saves it there) |
| Checkpoint reports | `docs/checkpoints/p4-s2.md` |
| Implementation log | The existing `docs/dev-notes/IMPLEMENTATION_NOTES.md`, appended in its existing format. Do not create `docs/implementation-notes.md` |
| Commit messages | `p4-s2/N: <what>`, following the repository's `phase-x/N:` rule, one commit per numbered item in Section 5 |
| `.gitignore` | Gains `.playwright-mcp/` |

---

## 4. How to work

1. **Phases and checkpoints.** The step has two phases. Phase A builds and stops with a checkpoint report. Phase B starts only after the user has pushed the tag and brought back the output of the exit check, which the user runs in WSL. Do not start Phase B until the user says so.
2. **Implementation notes.** Append to the existing log. Never edit or delete an earlier entry; correct a mistake with a new entry that refers to the old one. Each entry has the date, the step and phase, what changed, and any choice this brief did not fix.
3. **Tests first where it helps.** Write `test_events.py` alongside `events.py` in the same commit. Run the whole suite with `uv run --locked pytest -p no:cacheprovider -q` from `contract/` before every commit. All existing tests must still pass.
4. **Explain the packaging pieces.** The user is learning Python packaging. In the checkpoint report, give each new name (constant, helper, model, file) one line on what it does and a command that shows it. Compare it to an AWS idea where one fits.
5. **Follow existing patterns** recorded in the context pass: plain `pydantic.BaseModel`, snake_case field names on the wire, `Field(description=...)` on every field, a module docstring that names the decisions it covers, `StrEnum` style where an enum is needed (none is needed here), and docs prose without em dashes.

### 4a. Before Phase A

1. Read the root `CLAUDE.md`, `contract/CLAUDE.md` and `docs/checkpoints/p4-s2-context.md`.
2. Confirm HEAD is still `6d25b3a`. If there are newer commits, list them and stop.
3. Run the test suite once and confirm the baseline: 103 passed.
4. `uv` prints a warning about a broken Chocolatey `python3.14.exe` on PATH. It is noise. Confirm that `uv run python --version` reports 3.13 and carry on.

---

## 5. Phases

### Phase A: the events module

1. **`p4-s2/1`: housekeeping.** Add `.playwright-mcp/` to `.gitignore`. Commit this brief (`docs/briefs/CC_Brief_P4_S2_Contract.md`) and the context pass (`docs/checkpoints/p4-s2-context.md`), which is still uncommitted.

2. **`p4-s2/2`: `events.py` and its tests.** Build everything in Sections 3.1 and 3.2. `tests/test_events.py` covers at least:
   1. Defaults: a model built with only `event_type` and `service` has a version 4 `event_id`, `schema_version == 1`, an `emitted_at` within a few seconds of now with offset zero, `run_id is None`, `request_id is None` and `attrs == {}`.
   2. `emitted_at`: a naive datetime is rejected; `+08:00` is rejected; `datetime.UTC` and `timezone(timedelta(0))` are both accepted; the serialised value ends in `Z`.
   3. `schema_version=2` is rejected.
   4. An unknown field is rejected; assigning to a field after construction raises.
   5. `event_type`: `transfer.rejected` and `db.connect_timeout` pass; `Transfer.Rejected`, `transfer`, `transfer..x`, `transfer.rejected.` and a value with a space fail.
   6. `service`: `loadgen`, `db-init` and `control-plane` pass; `Loadgen`, `db_init`, `-x` and `x-` fail.
   7. `run_id`: `r-20261102T071200Z-a3f9` passes; uppercase hex, a missing `Z`, a missing suffix and a value containing a non-ASCII digit (for example `"٢"`) fail.
   8. `new_run_id()`: the result matches `RUN_ID_PATTERN`; with a given UTC time the timestamp part is exact; a naive time and a `+08:00` time raise `ValueError`.
   9. `run_id_from_header`: `None` gives `None`; a valid value comes back unchanged; malformed values, the empty string and a 10,000-character string give `None` without raising.
   10. `request_id_from_header`: a canonical lowercase and a canonical uppercase UUID give a `uuid.UUID`; the braced form, the `urn:uuid:` form, the 32-character form without hyphens and junk give `None` without raising.
   11. `attrs`: nested dictionaries, lists, numbers, booleans and `None` are accepted; a value that is not JSON, such as `object()`, is rejected.
   12. `to_json_line`: the result ends with exactly one `"\n"` and has no other newline, including when an `attrs` string contains `"\n"`; `EventEnvelope.model_validate_json(line)` gives a model equal to the original.
   13. Import isolation: in a subprocess, `import wallet_contract.events` leaves `fastapi` and `starlette` out of `sys.modules`.

3. **`p4-s2/3`: canonical request IDs.** Make the change in Section 3.3, with a test that the fallback is a 36-character string that parses as a version 4 UUID, and that an explicit `request_id` passes through unchanged.

4. **`p4-s2/4`: type marker and version comment.** Add the empty `py.typed`. Add the comment beside `FastAPI(version="0.1.0")` described in Section 3.4.

5. **`p4-s2/5`: version 0.2.0.** Set `version = "0.2.0"` in `contract/pyproject.toml`, then run `uv lock` from `contract/`. The lockfile records the project's own version, so without this step `uv run --locked` fails. Show `git diff contract/uv.lock`: the only change must be the `wallet-contract` version. If anything else in the lockfile changes, stop and report it. Update `contract/README.md` with a short section on the events module and on installing the package from another repository with this URL form:

   ```
   wallet-contract @ git+ssh://git@github.com/Ywintersss/fyp-predictive-failover-wallet-app.git@contract-v0.2.0#subdirectory=contract
   ```

   If `contract/CLAUDE.md` or the root `CLAUDE.md` lists the package's modules, add `events.py` there.

6. **Checks before the report.** Show each command and its output:
   1. The full test suite from `contract/`.
   2. `uv run python scripts/export_openapi.py` into a temporary file outside the repository, compared with `contract/openapi.json` (no difference), plus `git diff --exit-code -- contract/openapi.json frontend/src/api/schema.d.ts`.
   3. A wheel built into a temporary folder outside the repository (`uv build --wheel -o <tmp>`), with its file list. It must contain `wallet_contract/events.py` and `wallet_contract/py.typed`, and its `METADATA` must say `Version: 0.2.0`.
   4. `git log --oneline 6d25b3a..HEAD` and `git status --porcelain`. The status must be empty, since `.playwright-mcp/` is ignored from item 1 onward.

7. **`p4-s2/6`: Phase A checkpoint report.** Write `docs/checkpoints/p4-s2.md` (Section 8) and append the implementation notes, in one commit. Then stop and wait.

**After the user approves Phase A:**

1. Create the annotated tag `contract-v0.2.0` on the approved HEAD: `git tag -a contract-v0.2.0 -m "wallet_contract 0.2.0: event envelope and run and request headers (D108, D110, D112)"`.
2. Show `git cat-file -t contract-v0.2.0` (expect `tag`) and `git rev-parse contract-v0.2.0^{commit}`.
3. Give the user the push commands and wait: `git push origin main`, then `git push origin contract-v0.2.0`. No tag has ever been pushed from this repository, so the tag push is a separate, explicit command.

### Phase B: close-out

Entry: the user has pushed `main` and `contract-v0.2.0` and brings back the output of the exit check in Section 7.

1. Check the output against Section 7. The commit hash `uv` locked must equal `git rev-parse contract-v0.2.0^{commit}` from Phase A.
2. **`p4-s2/7`:** add a "Phase B: exit check" section to `docs/checkpoints/p4-s2.md` with the user's output, and append the implementation notes, in one commit.
3. After the user approves, create the annotated tag `p4-s2-contract` on that commit and give the user the push commands: `git push origin main`, then `git push origin p4-s2-contract`.

---

## 6. Things that commonly go wrong here

1. **`\d` is not `[0-9]`.** In Python's `re` and in pydantic's default Rust regex engine, `\d` matches every Unicode digit, so `r-٢٠٢٦...` would pass. Use `[0-9]`, and test it (Phase A, item 2.7).
2. **`ZoneInfo` on Windows.** Windows has no system time zone database, so `zoneinfo.ZoneInfo("UTC")` fails without the `tzdata` package. Use `datetime.UTC` or `timezone.utc`. Do not add `tzdata`.
3. **`uuid.UUID()` is lenient.** It accepts braces, `urn:uuid:` and the 32-character form. `request_id_from_header` must check the canonical form before parsing.
4. **Forgetting `uv lock` after the version bump.** `uv run --locked` then fails, or the lockfile keeps `0.1.0`.
5. **A description edit changes the OpenAPI file.** Every `Field(description=...)` on a model reachable from a route ends up in `openapi.json`. Leave `ErrorEnvelope` untouched apart from `make_error`'s fallback.
6. **`git add .` picks up `.playwright-mcp/`.**
7. **Lightweight tags.** Two of the three existing tags are lightweight. Use `git tag -a` for both new tags.
8. **Testing only from the source tree.** A file that is missing from the wheel still imports on Windows, where tests run from source, and fails in WSL. The wheel listing in Phase A, item 6.3 is the guard.
9. **Line endings.** `core.autocrlf=true` is set at system level, but `.gitattributes` overrides it for this repository. New files are fine. Do not change either setting.

---

## 7. Exit check (the user runs this in WSL)

Prerequisites in WSL: `uv` installed, and `ssh -T git@github.com` answers with the user's GitHub name. The infrastructure repository is not touched; the check uses a throwaway project.

```bash
cd "$(mktemp -d)"
uv init --bare --python 3.13
uv add "wallet-contract @ git+ssh://git@github.com/Ywintersss/fyp-predictive-failover-wallet-app.git@contract-v0.2.0#subdirectory=contract"
uv run python - <<'EOF'
from importlib.metadata import version
from wallet_contract.events import (
    EventEnvelope, RUN_ID_HEADER, REQUEST_ID_HEADER, new_run_id, to_json_line,
)
print("version:", version("wallet-contract"))
print("headers:", RUN_ID_HEADER, REQUEST_ID_HEADER)
event = EventEnvelope(event_type="check.installed", service="loadgen", run_id=new_run_id())
print(to_json_line(event), end="")
EOF
grep -A2 'name = "wallet-contract"' uv.lock
```

Pass when all of these hold:

1. `uv add` resolves and installs without asking for a password.
2. It prints `version: 0.2.0` and `headers: X-Run-Id X-Request-Id`.
3. It prints one JSON line whose `emitted_at` ends in `Z` and whose `run_id` matches `r-YYYYMMDDTHHMMSSZ-xxxx`.
4. The `uv.lock` entry shows a `git+ssh` source whose commit hash equals `git rev-parse contract-v0.2.0^{commit}` from Phase A.

If the installed `uv` does not know `--bare`, use `uv init --python 3.13` instead.

---

## 8. Checkpoint report format

Write the report to `docs/checkpoints/p4-s2.md`. Use these headings:

1. **Summary:** what this phase built, in a few lines.
2. **Files:** each file added or changed, with one line on its purpose.
3. **New names explained:** each constant, helper, model and file in one line, with an AWS comparison where one fits and a command that shows it.
4. **Evidence:** the commands from Phase A, item 6 and their output, trimmed.
5. **Choices this brief did not fix:** each choice, the alternatives and why you picked it.
6. **Deviations from this brief:** what and why. Write "None" if there are none.
7. **Open questions for the user.**
8. **Next manual steps for the user**, in order, with exact commands.

Phase B adds one section, "Phase B: exit check", under the existing headings.
