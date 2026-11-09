# Implementation notes

## Current state
- Phase: P4-S6 (services), stop 2 reached (2026-11-09). Brief: `docs/briefs/CC_Brief_P4_S6_Services.md`. Contract stays on `contract-v0.3.0` (D191). Running image `fyp/wallet-services:0.1.0-b38d8b3`
- Last checkpoint: P4-S6 stop 2 (Phase B), report in `docs/checkpoints/p4-s6-b.md`, tag `p4-s6-b-services`
- Waiting on the user: go-ahead for Phase C. The cluster records migration 002, so the `0.1.0` image's db-init would refuse (CC-110)
- Open review items: CC-112 (null pool keys on `existence_check`); deviation candidates CC-113 (request clock) and CC-116 (N1 background task)

## Entries

Entries are kept in one file per checkpoint. Numbering continues across files and is never reused. New entries go at the end of the file for the phase in progress, and each phase file ends with its checkpoint report.

| Phase | File | Entries |
|---|---|---|
| A: contract | [checkpoint-a.md](checkpoint-a.md) | CC-001 to CC-029, Checkpoint A report and addendum |
| B: frontend foundation | [checkpoint-b.md](checkpoint-b.md) | CC-030 to CC-040, Checkpoint B report and addendum |
| C: screens | [checkpoint-c.md](checkpoint-c.md) | CC-041 to CC-070, Checkpoint C report and addendum |
| P4-S2: contract additions | [p4-s2.md](p4-s2.md) | CC-071 to CC-077; checkpoint report in `docs/checkpoints/p4-s2.md` |
| P4-S3: thin backend | [p4-s3.md](p4-s3.md) | CC-078 to CC-104; checkpoint reports in `docs/checkpoints/p4-s3-b.md`, `p4-s3-c.md`, `p4-s3-d.md` |
| P4-S6: services | [p4-s6.md](p4-s6.md) | CC-105 to CC-119 so far; checkpoint reports in `docs/checkpoints/p4-s6-a.md`, `p4-s6-b.md`, `p4-s6-c.md` |
