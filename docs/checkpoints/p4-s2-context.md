# Context pass: services phase step 2 (contract additions)

HEAD: `6d25b3a22421c2ba5892e92560b773e08e7aa14b` (`docs: add the layout section to CLAUDE.md, plus contract/ and frontend/ guides`), branch `main`.

Read-only pass. Nothing was changed, committed, pushed or tagged. The only file created is this one. One wheel was built into the session scratchpad, outside the repository.

Shell note: every Git Bash command printed an fnm error first (`We can't find the necessary environment variables to replace the Node version`). The shell profile calls fnm without `fnm env`. It did not affect any command below and is trimmed from the outputs.

## 1. Environment

### 1.1 Paths

```
$ pwd
/d/Projects/FYP/fyp-predictive-failover-wallet-app
$ pwd -W
D:/Projects/FYP/fyp-predictive-failover-wallet-app
```

Windows form: `D:\Projects\FYP\fyp-predictive-failover-wallet-app`. No spaces.

### 1.2 Tools

```
$ git --version
git version 2.52.0.windows.1
$ uv --version
uv 0.12.19 (bea138450 2026-09-24 x86_64-pc-windows-msvc)
$ uv python list --only-installed
warning: Failed to inspect Python interpreter from first executable in the search path at `C:\ProgramData\chocolatey\bin\python3.14.exe`
  cause: ... Cannot find file at 'c:\python314\python.exe' ...
cpython-3.13.9-windows-x86_64-none    C:\Users\shawn\AppData\Local\Programs\Python\Python313\python.exe
$ ssh -V
OpenSSH_10.2p1, OpenSSL 3.5.4 30 Sep 2025
$ gh --version
bash: gh: command not found
```

`gh`: not installed. Only one usable Python is installed (3.13.9). A broken Chocolatey `python3.14.exe` shim sits on PATH and produces a warning on every uv interpreter discovery.

### 1.3 Files

| Path | State |
|---|---|
| `CLAUDE.md` | exists (root; also `contract/CLAUDE.md`, `frontend/CLAUDE.md`) |
| `docs/` | exists: `CC_KICKOFF.md`, `dev-notes/`, `superpowers/` |
| `docs/implementation-notes.md` | missing. The log is `docs/dev-notes/IMPLEMENTATION_NOTES.md`, with `checkpoint-a.md`, `checkpoint-b.md`, `checkpoint-c.md` beside it |
| `docs/briefs/` | missing |
| `docs/checkpoints/` | missing before this pass; created for this report |

## 2. Git state

### 2.1 Status and log

```
$ git status -sb
## main...origin/main
?? .playwright-mcp/
$ git branch --show-current
main
$ git log --oneline -15
6d25b3a docs: add the layout section to CLAUDE.md, plus contract/ and frontend/ guides
542f3e3 phase-c/review-4: apply CC-063 to SCREENS.md 4.7 with the review edits (CC-070)
f34e26e phase-c/review-3: apply the Checkpoint C approval points (CC-059 to CC-069)
5aa00b6 phase-c/10: checkpoint C report
2b7b494 phase-c/review-2: apply the Checkpoint C review rulings (CC-050 to CC-055)
1a02155 phase-c/review: Send again from the session list reuses the Not sent ID (CC-049)
f7ea8b3 phase-c/review: never store malformed balances; never show a pre-write balance as new
c046171 phase-c/9: add route-wide read-freeze and MSW import guard tests
e7cc417 phase-c/8h: wait for the page to unmount in the S1 polling test
adacde4 phase-c/8h: add the System status route
88e1446 phase-c/8g: add the Open account form with a reusable client ID
2158129 phase-c/8f: add the Notifications route
907ca50 phase-c/8e: add the Receipt route with the replica-lag message
e7e16ef phase-c/8d: add the Activity route with tabs, search, export and the session list
0b6d1ab phase-c/8c: add the Top up route
```

`.playwright-mcp/` is untracked and not ignored (`git check-ignore` returns nothing). It holds screenshots and console logs from earlier UI sessions.

### 2.2 Remote

```
$ git remote -v
origin  https://github.com/Ywintersss/fyp-predictive-failover-wallet-app.git (fetch)
origin  https://github.com/Ywintersss/fyp-predictive-failover-wallet-app.git (push)
```

HTTPS. Repository visibility (public or private) was not checked; `gh` is not installed.

### 2.3 Tags

```
$ git tag -l
checkpoint-a
checkpoint-b
checkpoint-c
$ git show-ref --tags -d
f79df9c7242bb2ce32685aa84c199af2aa514ff7 refs/tags/checkpoint-a
f25f4f72f95285dc2d7643ad08ebe695c3d2415e refs/tags/checkpoint-a^{}
9e6f3ab37df38d36ce635eed4267e8cc5a3cfb2a refs/tags/checkpoint-b
f34e26e68185a6fcf13dbfde7bfde332c3101450 refs/tags/checkpoint-c
$ git ls-remote --tags origin
(no output, exit 0)
```

`checkpoint-a` is annotated (points to commit `f25f4f7`). `checkpoint-b` and `checkpoint-c` are lightweight. No `contract-*` tags exist locally or on the remote. No tag of any kind has been pushed to `origin`.

### 2.4 Ahead or behind

```
$ git rev-list --left-right --count main...origin/main
0       0
$ git for-each-ref refs/remotes/origin/main
refs/remotes/origin/main 6d25b3a 2026-09-28 13:50:05 +0800
```

Level with `origin/main` as last recorded. There is no `.git/FETCH_HEAD`, so the tracking ref was last updated by a push or clone, not a fetch (inferred).

## 3. Line endings

### 3.1 Config

```
$ git config --show-origin --get-all core.autocrlf
file:C:/Program Files/Git/etc/gitconfig   true
$ git config --show-origin --get-all core.eol
(nothing, exit 1)
```

`core.autocrlf=true` comes from the Git for Windows system config. `.gitattributes` overrides it for this repository (see 3.3: working tree is LF).

### 3.2 `.gitattributes`

Already present, at the root only, tracked since commit `979bf58` (`phase-a/1: create contract uv project with pinned dependencies`):

```
* text=auto eol=lf
*.png binary
*.ico binary
*.woff2 binary
```

No nested `.gitattributes` files. No `.png`, `.ico` or `.woff2` files are tracked at present.

### 3.3 `git ls-files --eol` summary (211 tracked files)

| Column | Value | Count |
|---|---|---|
| index | `i/lf` | 209 |
| index | `i/none` | 2 |
| index | `i/crlf`, `i/mixed`, `i/-text` | 0 |
| worktree | `w/lf` | 209 |
| worktree | `w/none` | 2 |
| attr | `text=auto eol=lf` | 211 |

The two `none` files are empty: `contract/tests/__init__.py` and `contract/wallet_contract/models/__init__.py`. No file is `crlf` or `mixed` in the index.

### 3.4 Estimate for `* text=auto eol=lf` plus `git add --renormalize .` (not run)

The rule is already in force and every index blob is LF. Renormalising would change 0 files and no index content (inferred from 3.3). The `.gitattributes` part of the next step is already done; any commit there would only change the binary lines, if anything.

## 4. The contract package

### 4.1 Tree (excluding `__pycache__`, `.venv`, `.pytest_cache`)

```
contract/
  .python-version
  CLAUDE.md
  README.md
  openapi.json
  pyproject.toml
  uv.lock
  scripts/export_openapi.py
  tests/
    __init__.py  conftest.py  test_app.py  test_errors.py  test_export.py
    test_idempotency.py  test_internal.py  test_models.py  test_money.py
    test_openapi_valid.py
  wallet_contract/
    __init__.py  app.py  errors.py  idempotency.py  money.py  pagination.py  responses.py
    models/
      __init__.py  accounts.py  internal.py  loadgen.py  notifications.py
      query.py  status.py  transactions.py
```

### 4.2 `contract/pyproject.toml`

```toml
[project]
name = "wallet-contract"
version = "0.1.0"
description = "Pydantic models and the OpenAPI contract for the FYP wallet."
readme = "README.md"
requires-python = "==3.13.*"
dependencies = [
    "fastapi==0.141.1",
    "pydantic==2.13.5",
]

[build-system]
requires = ["hatchling==1.32.4"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["wallet_contract"]

[tool.pytest.ini_options]
testpaths = ["tests"]

[dependency-groups]
dev = [
    "httpx2==2.13.1",
    "openapi-spec-validator==0.9.0",
    "pytest==9.1.1",
]
```

No root `pyproject.toml`, no root `uv.lock`, no uv workspace. `contract/` has its own tracked `uv.lock` (lock `version = 1`, `revision = 3`, `requires-python = "==3.13.*"`, 37 packages) and its own `.python-version`.

### 4.3 Build

- Backend: hatchling, pinned `==1.32.4`.
- Distribution name `wallet-contract`; import name `wallet_contract`; wheel file `wallet_contract-0.1.0-py3-none-any.whl`.
- Discovery: explicit `packages = ["wallet_contract"]`, so every module under that folder is included. Tests, scripts and `openapi.json` are not.

```
$ uv build --wheel -o <scratchpad>/wheel
Successfully built ...\scratchpad\wheel\wallet_contract-0.1.0-py3-none-any.whl
(contents)
wallet_contract/__init__.py
wallet_contract/app.py
wallet_contract/errors.py
wallet_contract/idempotency.py
wallet_contract/money.py
wallet_contract/pagination.py
wallet_contract/responses.py
wallet_contract/models/__init__.py
wallet_contract/models/accounts.py
wallet_contract/models/internal.py
wallet_contract/models/loadgen.py
wallet_contract/models/notifications.py
wallet_contract/models/query.py
wallet_contract/models/status.py
wallet_contract/models/transactions.py
wallet_contract-0.1.0.dist-info/METADATA
wallet_contract-0.1.0.dist-info/WHEEL
wallet_contract-0.1.0.dist-info/RECORD
```

A new module such as `wallet_contract/events.py` would be included without config changes (inferred from the explicit package list). There is no `py.typed` marker, so type checkers in a consuming repo treat the package as untyped (observed absence; consequence inferred). `git status` was unchanged after the build.

### 4.4 Version

Declared `0.1.0` in `pyproject.toml`. Nothing reads it: no `importlib.metadata` and no `__version__` anywhere in `contract/`. A separate, hard-coded `version="0.1.0"` is passed to `FastAPI(...)` in `app.py:34-38`, which becomes `info.version` in `openapi.json`. The two are not linked.

### 4.5 Python and dependencies

| Item | Value |
|---|---|
| `requires-python` | `==3.13.*` |
| `.python-version` | `3.13` |
| Runtime deps | `fastapi==0.141.1`, `pydantic==2.13.5` (pydantic v2) |
| Dev group | `httpx2==2.13.1`, `openapi-spec-validator==0.9.0`, `pytest==9.1.1` |
| Build | `hatchling==1.32.4` |

Every dependency is an exact `==` pin, as the repo rules require.

### 4.6 Platform markers

No direct dependency is Linux-only or Windows-only, and `pyproject.toml` has no markers. The lockfile carries upstream markers only: `colorama; sys_platform == 'win32'` (from pytest) and `sys_platform != 'emscripten'` / `== 'emscripten'` entries under `httpx2`.

## 5. Conventions the envelope must follow

### 5.1 Models

- Base class is plain `pydantic.BaseModel`. No shared base model exists.
- `model_config = ConfigDict(extra="forbid")` appears only on request bodies: `AccountCreate`, `TransferCreate`, `TopUpCreate`, `MarkReadRequest`, `NotificationCreate`. Response models use the default (`extra="ignore"`).
- No `frozen`, no `populate_by_name`, no alias generator. Field names are snake_case on the wire.
- Descriptions are attached with `Field(description=...)` and appear in `openapi.json`. Module docstrings name the endpoint IDs and decision codes they cover (G8, CC-024 and so on).

### 5.2 Datetimes

Every timestamp is `pydantic.AwareDatetime`. Naive datetimes are rejected. UTC is not normalised: an offset is kept as given. Checked with pydantic 2.13.5:

```
UTC input      -> {"t":"2026-11-02T01:02:03Z"}
+08:00 input   -> {"t":"2026-11-02T09:02:03+08:00"}
naive input    -> ValidationError
```

So `emitted_at` as "timezone-aware UTC" (D108) needs its own validator or serialiser; `AwareDatetime` alone allows any offset.

### 5.3 UUIDs

- Responses use `uuid.UUID`.
- Client-generated IDs use `ClientId = Annotated[UUID4, WithJsonSchema({"type": "string", "format": "uuid"})]` in `idempotency.py:24`. It validates version 4 and publishes `format: uuid` because strict validators reject `uuid4` (CC-029).
- No generator helper and no UUIDv5 anywhere. The only generation is `uuid.uuid4().hex` in `errors.py:58`, which gives 32 hex characters with no hyphens.

### 5.4 Mentions (contract Python files, plus repo-wide checks)

`run_id`:
- `contract/wallet_contract/models/loadgen.py:15` `run_id: str | None`
- `contract/tests/test_models.py:160` (fixture with `"run_id": None`)
- Outside the contract: `frontend/src/api/schema.d.ts:514` (`run_id: string | null`), `frontend/src/app/runStatus.tsx:46`, `frontend/src/app/runStatus.test.tsx:33`, `frontend/src/mocks/handlers.ts:165` (`run_id: running ? "run-mock-001" : null`), `frontend/src/mocks/scenarios.test.ts:113`, and the phase A and C plan files under `docs/superpowers/plans/`.

`request_id`:
- `contract/wallet_contract/errors.py:44` `request_id: str = Field(description="Correlates the response with server logs.")`
- `contract/wallet_contract/errors.py:51` `make_error(code, message, request_id: str | None = None)`
- `contract/wallet_contract/errors.py:58` `request_id=request_id or uuid.uuid4().hex`
- `contract/tests/test_errors.py:33, 39, 44, 46, 52`

`transaction_id`:
- `contract/wallet_contract/models/internal.py:18`, `models/notifications.py:14`
- `contract/wallet_contract/app.py:151, 161, 212, 217` (path parameter)
- `contract/tests/test_internal.py:13`, `tests/test_app.py:19, 23`

`envelope` (all refer to the error envelope):
- `contract/wallet_contract/errors.py:1, 47, 52, 53` (`class ErrorEnvelope`)
- `contract/wallet_contract/responses.py:1, 5, 7, 13, 16, 17, 21, 25`
- `contract/wallet_contract/app.py:47, 51, 52, 57, 58`
- `contract/tests/test_app.py`, `tests/test_errors.py` (several)

`event`, `schema_version`, `event_id`, `emitted_at`, `X-Run-Id`, `X-Request-Id`: no matches in any tracked file (`git grep -i`, excluding `frontend/package-lock.json`). No header-name constant exists anywhere, and no route declares a `Header` parameter.

### 5.5 `models/loadgen.py`

```python
1  """L1 model. The Load Generator answers from memory and never touches a database (G8)."""
...
13 class LoadgenStatus(BaseModel):
14     state: RunState
15     run_id: str | None
16     ends_at: AwareDatetime | None
17     checked_at: AwareDatetime
```

`run_id` is a nullable plain `str` with no pattern and no `Field` description. The route in `app.py:291-296` repeats the note: `"L1. Run state from memory. Never touches a database (G8)."`

### 5.6 Error codes

`errors.py` defines `class ErrorCode(StrEnum)` with 10 members whose values equal their names in UPPER_SNAKE (`VALIDATION_ERROR`, ..., `INTERNAL_ERROR`). A separate `RETRYABLE: dict[ErrorCode, bool]` maps each code. `responses.py` builds FastAPI `responses=` dicts from `dict[int, list[ErrorCode]]` and always adds 500 `INTERNAL_ERROR`. `contract/CLAUDE.md` notes that the frontend's `ERROR_CODES` in `frontend/src/lib/api.ts` fails typecheck if a code is added here only.

### 5.7 Enum and value style

All enums are `enum.StrEnum`. Member names are UPPER_SNAKE. Values are lowercase for domain enums (`"idle"`, `"running"`, `"topup"`, `"account"`, `"primary"`, `"in"`) and UPPER_SNAKE for error codes. No multi-word lowercase value exists yet, so snake_case versus kebab-case for values like an `event_type` is not settled by precedent (inferred). Fixed single values use `Literal[...]` (`currency: Literal["MYR"]`, `time_zone: Literal["Asia/Kuala_Lumpur"]`).

`ServiceName` (`models/status.py:8-12`) has `account`, `transaction`, `query`, `notification`. It has no `loadgen` member.

## 6. Tests

### 6.1 Layout

pytest, 9 test modules in `contract/tests/`, `testpaths = ["tests"]` in `pyproject.toml`, no other pytest options. `tests/conftest.py` has one session fixture, `openapi_spec`, a deep copy of `app.openapi()`. `tests/__init__.py` is empty.

### 6.2 How tests are run

`contract/README.md` and `contract/CLAUDE.md` both say: from `contract/`, `uv sync` then `uv run pytest`. There is no CI.

```
$ cd contract && uv run --locked pytest -p no:cacheprovider -q
........................................................................ [ 69%]
...............................                                          [100%]
103 passed in 2.17s
```

`--locked` succeeded, so the lockfile is current.

### 6.3 Counts

103 passed, 0 failed, 0 skipped. pytest reported 2.17s; wall clock 3.1s.

### 6.4 Staleness checks

- `tests/test_export.py::test_committed_spec_is_up_to_date` runs the export script into a temp file and asserts byte equality with the committed `contract/openapi.json`. Two other tests check determinism across `PYTHONHASHSEED` values and sorted LF JSON.
- `tests/test_openapi_valid.py` validates the committed file as OpenAPI 3.1.
- No snapshot of the generated frontend types exists in `contract/`. The frontend side is guarded only by `tsc` (see 5.6 for `ERROR_CODES`).

## 7. OpenAPI and frontend coupling

### 7.1 What the export covers

`scripts/export_openapi.py` dumps `wallet_contract.app.app.openapi()` with sorted keys, 2-space indent, UTF-8, LF and one trailing newline. FastAPI only emits schemas reachable from the routes registered in `app.py`. A new module that no route references would not change `openapi.json` (inferred from FastAPI behaviour). Precedent: `models/internal.py` (`NotificationCreate`) is in the package but absent from the public spec because no public route uses it.

It would change if the header were added as a `Header(...)` parameter on any route, or if an event model were used in a route's `response_model` or `responses`.

### 7.2 `gen:api`

`frontend/package.json:16`:

```
"gen:api": "openapi-typescript ../contract/openapi.json -o src/api/schema.d.ts"
```

Reads `contract/openapi.json`, writes `frontend/src/api/schema.d.ts`. Both files are tracked.

## 8. CI

`.github/` does not exist. No workflows. Nothing runs when a `contract-v*` tag is pushed.

## 9. Conflicts and surprises

1. **`.gitattributes` already exists (D134).** `* text=auto eol=lf` has been in place since `979bf58` (phase A step 1), and all 211 index blobs are LF. It cannot be "the first commit" of the repository: the history starts at `3143cd6` (setup). If the register means "the first commit of this step", that commit would be empty or only touch the binary lines. A renormalise changes nothing.
2. **Name collision on "envelope".** `ErrorEnvelope`, `responses.py` and the README already use "envelope" for the error body `{ "error": {...} }`. An event model named plainly `Envelope` would be ambiguous. `EventEnvelope` or similar avoids it (suggestion).
3. **`request_id` format differs.** The existing error envelope makes `request_id` a required `str`, generated as `uuid.uuid4().hex` (32 hex, no hyphens). D108's nullable `request_id` on events has no stated format. If the two must correlate, one format needs choosing, and `X-Request-Id` is not defined anywhere yet.
4. **UTC is not enforced (D108).** `AwareDatetime` accepts any offset and serialises it as given (`+08:00` stays `+08:00`). `emitted_at` needs an explicit UTC check or conversion. No existing helper does this.
5. **`run_id` format is not enforced (D110).** `LoadgenStatus.run_id` is a plain `str | None` with no pattern. Frontend mocks use `"run-mock-001"`, which does not match `r-YYYYMMDDTHHMMSSZ-xxxx`. Adding a pattern to `LoadgenStatus.run_id` would change `openapi.json` and the frontend types, and would break those mocks if they validated against it. Leaving it plain matches D110 as written.
6. **`service` field typing.** `ServiceName` has no `loadgen` member. If the envelope's `service` reuses `ServiceName`, the Load Generator cannot emit events without an enum change, which also changes the public S1 path parameter in `openapi.json`. A plain `str` or a separate enum avoids that.
7. **No UUID helper.** `ClientId` validates UUIDv4 but nothing generates one. `event_id` generation would be new code, probably a `default_factory=uuid.uuid4` (suggestion).
8. **`fastapi` is a hard runtime dependency (D112).** Installing `wallet_contract` as a Git dependency pulls `fastapi==0.141.1` and `pydantic==2.13.5` as exact pins. Any infrastructure package that pins a different FastAPI or pydantic will fail to resolve. A consumer that only wants the envelope still gets FastAPI and Starlette. `wallet_contract/__init__.py` does not import `app`, so importing a pydantic-only module does not import FastAPI at runtime.
9. **The contract's `uv.lock` does not travel.** uv ignores a dependency's own lockfile; the consumer resolves from `pyproject.toml` constraints (inferred from uv behaviour). Because those constraints are exact pins, the result should match, but transitive versions (starlette, pydantic-core, typing-extensions) will come from the consumer's lock.
10. **No tags on the remote.** `checkpoint-a`, `-b`, `-c` were never pushed. A `contract-vX.Y.Z` tag must be pushed explicitly (`git push origin <tag>`) before WSL can fetch it. Two of the three existing tags are lightweight and one is annotated, so there is no settled tag style.
11. **HTTPS remote, unknown visibility.** If the GitHub repository is private, uv in WSL needs credentials for `git+https://...` (a credential helper or token), or an SSH URL with a key in WSL. Not checked: `gh` is not installed.
12. **Version is unlinked from the tag.** `pyproject.toml` says `0.1.0`, `app.py` separately says `0.1.0`, and nothing reads either. A tag `contract-v0.2.0` on a tree still declaring `0.1.0` would install as `wallet-contract 0.1.0`. Bumping needs both places, and changing the `FastAPI(version=...)` value changes `openapi.json` and `schema.d.ts`.
13. **Python 3.13 (D34, D120) matches.** `requires-python = "==3.13.*"` and `.python-version` is `3.13`. The `==3.13.*` bound means the infrastructure repo must also run 3.13; 3.14 will refuse to install it.
14. **Platform markers (D134).** No Linux-only or Windows-only direct dependency exists. Only upstream markers appear in the lock (`colorama` on win32, emscripten markers under `httpx2`).
15. **No `py.typed`.** Type checkers in the infrastructure repo will treat `wallet_contract` as untyped unless one is added.
16. **No CI.** Nothing checks the contract on push or tag. `test_export.py` is the only guard against a stale `openapi.json`, and it runs only locally.
17. **Repository rules that bind the step.** Root `CLAUDE.md`: one commit per numbered step with a message naming phase and step (`phase-b/4: ...`); a new dependency needs a log entry before it is added; docs prose has no em dashes; anything touching measurement is a deviation candidate. The brief's `services/` folder does not exist. Log entries go in `docs/dev-notes/checkpoint-<x>.md`, not `docs/implementation-notes.md`, and no services-phase file exists yet.
18. **Untracked `.playwright-mcp/`.** Not ignored. A careless `git add .` in the next step would commit screenshots and console logs.
19. **Windows shell noise.** `core.autocrlf=true` at system level (overridden by `.gitattributes`), a broken Chocolatey `python3.14.exe` on PATH, and an fnm profile error on every Git Bash start. None blocked this pass.

## 10. Finish

```
$ git status --porcelain
?? .playwright-mcp/
?? docs/checkpoints/
```

`docs/checkpoints/` contains only `p4-s2-context.md`. `.playwright-mcp/` was untracked before this pass. Nothing is committed.
