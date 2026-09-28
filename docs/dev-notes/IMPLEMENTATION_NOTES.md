# Implementation notes

## Current state
- Phase: C closed (2026-09-28). The services work waits for its brief
- Last checkpoint: C (2026-09-28), approved and tagged `checkpoint-c`
- Waiting on the user: the services brief
- Open review items: none

## Entries

Entries are kept in one file per checkpoint. Numbering continues across files and is never reused. New entries go at the end of the file for the phase in progress, and each phase file ends with its checkpoint report.

| Phase | File | Entries |
|---|---|---|
| A: contract | [checkpoint-a.md](checkpoint-a.md) | CC-001 to CC-029, Checkpoint A report and addendum |
| B: frontend foundation | [checkpoint-b.md](checkpoint-b.md) | CC-030 to CC-040, Checkpoint B report and addendum |
| C: screens | [checkpoint-c.md](checkpoint-c.md) | CC-041 to CC-070, Checkpoint C report and addendum |
