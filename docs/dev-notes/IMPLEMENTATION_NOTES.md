# Implementation notes

## Current state
- Phase: P4-S3 (thin backend), stop 2 reached (2026-11-04). Brief: `docs/briefs/CC_Brief_P4_S3_Backend.md`. `contract-v0.3.0` on `ddea252`, not pushed
- Last checkpoint: P4-S3 stop 2 (Phase C), report in `docs/checkpoints/p4-s3-c.md`, tag `p4-s3-c-services`
- Waiting on the user: go-ahead for Phase D
- Open review items: CC-091 (pool defaults, bounded deadlock test)

## Entries

Entries are kept in one file per checkpoint. Numbering continues across files and is never reused. New entries go at the end of the file for the phase in progress, and each phase file ends with its checkpoint report.

| Phase | File | Entries |
|---|---|---|
| A: contract | [checkpoint-a.md](checkpoint-a.md) | CC-001 to CC-029, Checkpoint A report and addendum |
| B: frontend foundation | [checkpoint-b.md](checkpoint-b.md) | CC-030 to CC-040, Checkpoint B report and addendum |
| C: screens | [checkpoint-c.md](checkpoint-c.md) | CC-041 to CC-070, Checkpoint C report and addendum |
| P4-S2: contract additions | [p4-s2.md](p4-s2.md) | CC-071 to CC-077; checkpoint report in `docs/checkpoints/p4-s2.md` |
| P4-S3: thin backend | [p4-s3.md](p4-s3.md) | CC-078 onward; checkpoint reports in `docs/checkpoints/p4-s3-b.md`, `p4-s3-c.md`, `p4-s3-d.md` |
