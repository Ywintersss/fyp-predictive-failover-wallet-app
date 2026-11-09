# P4-S6 stop 2: Phase B (services)

Written 9 Nov 2026. Brief `docs/briefs/CC_Brief_P4_S6_Services.md`, Phase B. Notes CC-111 to CC-119 in `docs/dev-notes/p4-s6.md`.

## Commits

| Commit | Item | Note |
|---|---|---|
| `53aa4db` p4-s6/7 | Per-command settings, dispatch table, reader pool (4.3) | CC-111 |
| `32fa49e` p4-s6/8 | `phase` split into `acquire`, `query`, `commit`, with pool sizes (4.4) | CC-112 |
| `e80a700` p4-s6/9 | Request clock at the last body chunk (4.5) | CC-113 (deviation candidate) |
| `fa2e750` p4-s6/10 | Query Service, Q1 to Q7, replica guard (4.6) | CC-114 |
| `fcf5798` p4-s6/11 | Notification Service, N1 to N3 (4.7) | CC-115 |
| `a9b50ae` p4-s6/12 | N1 call from T1 (4.8) | CC-116 (deviation candidate) |
| `61156c1` p4-s6/13 | T2, T3, A1 (4.9) | CC-117 |
| `1cdbbf5` p4-s6/14 | Metrics check across the four services (4.11) | CC-118 |
| p4-s6/15 | This report | CC-119 |

## Route table as built

Every Query route runs inside one `BEGIN READ ONLY` transaction on one connection from the reader pool (`wallet_ro`, `wallet_reader`), after the guard statement. Everything else uses the writer pool (`wallet_rw`, `wallet_writer`). Every pool access goes through `run_on`, so a failure is `acquire` or `query` (or `commit` for T1 and T2).

| Route | Path | Service, pool | SQL (below) | Errors |
|---|---|---|---|---|
| A1 | `POST /api/accounts` | Account, writer | `A1_INSERT`, then `A1_READ` on a conflict | 409, 422, 503 |
| A2 | `GET /api/accounts/{id}` | Account, writer | unchanged from step 3 | 404, 422, 503 |
| T1 | `POST /api/transfers` | Transaction, writer | unchanged from step 3, plus N1 after a new 201 | as step 3 |
| T2 | `POST /api/topups` | Transaction, writer | `T2 LOCK`, `T2 STORED`, `T2 CREDIT`, `T2 INSERT` in one transaction | 404, 409, 422, 503 |
| T3 | `GET /api/transactions/{id}` | Transaction, writer | `TRANSACTION` | 404, 422, 503 |
| Q1 | `GET /api/query/accounts` | Query, reader | `GUARD`, `Q1_FIRST` or `Q1_NEXT` | 422, 503 |
| Q2 | `GET /api/query/accounts/{id}` | Query, reader | `GUARD`, `Q2` | 404, 422, 503 |
| Q3 | `GET /api/query/accounts/{id}/transactions` | Query, reader | `GUARD`, one of six `Q3` statements (direction x first or next page), `ACCOUNT_EXISTS` only when the page is empty | 404, 422, 503 |
| Q4 | `GET /api/query/transactions/{id}` | Query, reader | `GUARD`, `TRANSACTION` | 404, 422, 503 |
| Q5 | `GET /api/query/accounts/{id}/summary?month` | Query, reader | `GUARD`, `Q5` | 404, 422, 503 |
| Q6 | `GET /api/query/accounts/{id}/export.csv?from&to` | Query, reader | `GUARD`, `Q6` (`$4` = 10,001), `ACCOUNT_EXISTS` when empty | 404, 422, 503 as JSON |
| Q7 | `GET /api/query/accounts/{id}/recipients?limit` | Query, reader | `GUARD`, `Q7`, `ACCOUNT_EXISTS` when empty | 404, 422, 503 |
| N1 | `POST /internal/notifications` | Notification, writer | `N1` | 204; 422 (validation, unknown account or transaction), 503 |
| N2 | `GET /api/notifications?account_id` | Notification, writer | `N2_FIRST` or `N2_NEXT`, then `N2_UNREAD` | 422, 503 |
| N3 | `POST /api/notifications/read` | Notification, writer | `N3` | 422 (unknown `up_to_id`), 503 |
| S1 | `GET /api/status/{service}` | each service's own pool | `SELECT pg_is_in_recovery()` | always 200 |

Q3 `in` and `out` use one branch each (`to_account_id` and `from_account_id`); without a direction, the `UNION ALL` of both. The `-next` variants add `AND (t.created_at, t.id) < ($3, $4)` to each branch. T1's statements are unchanged from step 3 (`transaction/logic.py`).

The SQL, printed from the committed constants:

```sql
-- GUARD
/* guard */ SELECT pg_is_in_recovery(), inet_server_addr()::text

-- Q1_FIRST
/* q1-first */
SELECT id, owner_name, currency, created_at FROM accounts ORDER BY created_at, id LIMIT $1

-- Q1_NEXT
/* q1-next */
SELECT id, owner_name, currency, created_at FROM accounts
WHERE (created_at, id) > ($1, $2) ORDER BY created_at, id LIMIT $3

-- Q2
/* q2 */ SELECT id, owner_name, currency, balance, created_at, updated_at FROM accounts WHERE id = $1

-- Q3 all
/* q3-all */
SELECT h.*, f.owner_name AS from_name, a.owner_name AS to_name FROM ((SELECT t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at FROM transactions t WHERE t.from_account_id = $1 ORDER BY t.created_at DESC, t.id DESC LIMIT $2) UNION ALL (SELECT t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at FROM transactions t WHERE t.to_account_id = $1 ORDER BY t.created_at DESC, t.id DESC LIMIT $2)) h
LEFT JOIN accounts f ON f.id = h.from_account_id JOIN accounts a ON a.id = h.to_account_id
ORDER BY h.created_at DESC, h.id DESC LIMIT $2

-- Q3 all next
/* q3-all-next */
SELECT h.*, f.owner_name AS from_name, a.owner_name AS to_name FROM ((SELECT t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at FROM transactions t WHERE t.from_account_id = $1 AND (t.created_at, t.id) < ($3, $4) ORDER BY t.created_at DESC, t.id DESC LIMIT $2) UNION ALL (SELECT t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at FROM transactions t WHERE t.to_account_id = $1 AND (t.created_at, t.id) < ($3, $4) ORDER BY t.created_at DESC, t.id DESC LIMIT $2)) h
LEFT JOIN accounts f ON f.id = h.from_account_id JOIN accounts a ON a.id = h.to_account_id
ORDER BY h.created_at DESC, h.id DESC LIMIT $2

-- Q3 in
/* q3-in */
SELECT h.*, f.owner_name AS from_name, a.owner_name AS to_name FROM (SELECT t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at FROM transactions t WHERE t.to_account_id = $1 ORDER BY t.created_at DESC, t.id DESC LIMIT $2) h
LEFT JOIN accounts f ON f.id = h.from_account_id JOIN accounts a ON a.id = h.to_account_id
ORDER BY h.created_at DESC, h.id DESC LIMIT $2

-- Q3 out
/* q3-out */
SELECT h.*, f.owner_name AS from_name, a.owner_name AS to_name FROM (SELECT t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at FROM transactions t WHERE t.from_account_id = $1 ORDER BY t.created_at DESC, t.id DESC LIMIT $2) h
LEFT JOIN accounts f ON f.id = h.from_account_id JOIN accounts a ON a.id = h.to_account_id
ORDER BY h.created_at DESC, h.id DESC LIMIT $2

-- Q4/T3 TRANSACTION
/* transaction */
SELECT t.id, t.kind, t.from_account_id, f.owner_name AS from_name, t.to_account_id, a.owner_name AS to_name,
       t.amount, t.reference, t.created_at
FROM transactions t
LEFT JOIN accounts f ON f.id = t.from_account_id
JOIN accounts a ON a.id = t.to_account_id
WHERE t.id = $1

-- ACCOUNT_EXISTS
/* account-exists */ SELECT EXISTS (SELECT 1 FROM accounts WHERE id = $1)

-- Q5
/* q5 */
WITH bounds AS (
  SELECT make_date($2, $3, 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AS lo,
         (make_date($2, $3, 1) + interval '1 month')::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AS hi
)
SELECT EXISTS (SELECT 1 FROM accounts WHERE id = $1) AS exists,
       coalesce((SELECT sum(t.amount) FROM transactions t, bounds b
                 WHERE t.to_account_id = $1 AND t.created_at >= b.lo AND t.created_at < b.hi), 0) AS money_in,
       coalesce((SELECT sum(t.amount) FROM transactions t, bounds b
                 WHERE t.from_account_id = $1 AND t.created_at >= b.lo AND t.created_at < b.hi), 0) AS money_out

-- Q6
/* q6 */
SELECT h.*, f.owner_name AS from_name, a.owner_name AS to_name FROM ((SELECT t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at FROM transactions t WHERE t.from_account_id = $1 AND t.created_at >= ($2::date)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND t.created_at < ($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' ORDER BY t.created_at DESC, t.id DESC LIMIT $4) UNION ALL (SELECT t.id, t.kind, t.from_account_id, t.to_account_id, t.amount, t.reference, t.created_at FROM transactions t WHERE t.to_account_id = $1 AND t.created_at >= ($2::date)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND t.created_at < ($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' ORDER BY t.created_at DESC, t.id DESC LIMIT $4)) h
LEFT JOIN accounts f ON f.id = h.from_account_id JOIN accounts a ON a.id = h.to_account_id
ORDER BY h.created_at DESC, h.id DESC LIMIT $4

-- Q7
/* q7 */
SELECT r.to_account_id AS account_id, a.owner_name, r.last_sent_at
FROM (SELECT to_account_id, max(created_at) AS last_sent_at FROM transactions
      WHERE from_account_id = $1 GROUP BY to_account_id
      ORDER BY last_sent_at DESC, to_account_id LIMIT $2) r
JOIN accounts a ON a.id = r.to_account_id
ORDER BY r.last_sent_at DESC, r.to_account_id

-- N1
/* n1 */
INSERT INTO notifications (id, account_id, transaction_id, message, amount) VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (transaction_id, account_id) DO NOTHING

-- N2_FIRST
/* n2-first */
SELECT id, account_id, transaction_id, message, amount, read_at, created_at FROM notifications WHERE account_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2

-- N2_NEXT
/* n2-next */
SELECT id, account_id, transaction_id, message, amount, read_at, created_at FROM notifications WHERE account_id = $1 AND (created_at, id) < ($3, $4)
ORDER BY created_at DESC, id DESC LIMIT $2

-- N2_UNREAD
/* n2-unread */ SELECT count(*) FROM notifications WHERE account_id = $1 AND read_at IS NULL

-- N3
/* n3 */
WITH t AS (SELECT created_at, id FROM notifications WHERE id = $2 AND account_id = $1),
marked AS (
  UPDATE notifications n SET read_at = now() FROM t
  WHERE n.account_id = $1 AND n.read_at IS NULL AND (n.created_at, n.id) <= (t.created_at, t.id)
  RETURNING n.id
)
SELECT EXISTS (SELECT 1 FROM t) AS found,
       (SELECT count(*) FROM notifications WHERE account_id = $1 AND read_at IS NULL)
       - (SELECT count(*) FROM marked) AS unread

-- A1_INSERT
/* a1-insert */
INSERT INTO accounts (id, owner_name, currency, balance) VALUES ($1, $2, $3, 0)
ON CONFLICT (id) DO NOTHING
RETURNING id, owner_name, currency, balance, created_at, updated_at

-- A1_READ
/* a1-read */ SELECT id, owner_name, currency, balance, created_at, updated_at FROM accounts WHERE id = $1

-- T2 LOCK
SELECT id, currency, balance FROM accounts WHERE id = $1 FOR UPDATE

-- T2 STORED
SELECT id, kind, from_account_id, to_account_id, amount, to_balance_after, created_at
FROM transactions WHERE id = $1

-- T2 CREDIT
UPDATE accounts SET balance = balance + $2, updated_at = now() WHERE id = $1 RETURNING balance, updated_at

-- T2 INSERT
INSERT INTO transactions (id, kind, from_account_id, to_account_id, amount, currency, reference,
                          from_balance_after, to_balance_after, created_at)
VALUES ($1, 'topup', NULL, $2, $3, $4, NULL, NULL, $5, now())
RETURNING created_at
```

## Q1, Q3 and N2 plans (EXPLAIN, no ANALYZE)

Run as `wallet_owner` on the primary inside one transaction: 100,000 synthetic transactions (10 percent top-ups) across the 1,000 seed accounts and 20,000 notifications loaded, `ANALYZE`, the committed statements explained with the account `seed_account_id(7)` (200 rows), then `ROLLBACK` and a plain `ANALYZE` to restore the real statistics. Script: `explain_final.py` in the session scratchpad.

**Q3 without a direction.** First tried as `from_account_id = $1 OR to_account_id = $1` (CC-114): `Sort` over a `BitmapOr` of the two indexes, cost 568. The `UNION ALL` of the two `LIMIT` index scans plans a `Merge Append` with no sort, cost 84.6 for the page alone. Chosen: `UNION ALL`. No index was added. For `in` and `out`, the page is an index scan; the name join over its 21 rows hashes the 1,002-row `accounts` table (two seq scans of cost 29) and sorts 21 rows. That is cheap at this size and never scans `transactions`. N2 uses a bitmap scan on its index and sorts the 22 rows of one account.

```
loaded: INSERT 0 100000 INSERT 0 19998
rows: 100107 for the account: 200

--- Q1 first page (q1-first)
Limit  (cost=0.28..4.88 rows=51 width=45)
  ->  Index Scan using accounts_created_at_id_idx on accounts  (cost=0.28..90.66 rows=1002 width=45)

--- Q1 next page (q1-next)
Limit  (cost=0.28..5.20 rows=51 width=45)
  ->  Index Scan using accounts_created_at_id_idx on accounts  (cost=0.28..92.29 rows=952 width=45)
        Index Cond: (ROW(created_at, id) > ROW('2026-01-01 00:00:51+00'::timestamp with time zone, '00000000-0000-0000-0000-000000000000'::uuid))

--- Q3 direction=in (q3-in)
Limit  (cost=153.41..153.46 rows=21 width=135)
  ->  Sort  (cost=153.41..153.46 rows=21 width=135)
        Sort Key: t.created_at DESC, t.id DESC
        ->  Hash Join  (cost=119.96..152.94 rows=21 width=135)
              Hash Cond: (a.id = t.to_account_id)
              ->  Seq Scan on accounts a  (cost=0.00..29.02 rows=1002 width=33)
              ->  Hash  (cost=119.69..119.69 rows=21 width=118)
                    ->  Hash Right Join  (cost=86.73..119.69 rows=21 width=118)
                          Hash Cond: (f.id = t.from_account_id)
                          ->  Seq Scan on accounts f  (cost=0.00..29.02 rows=1002 width=33)
                          ->  Hash  (cost=86.46..86.46 rows=21 width=101)
                                ->  Limit  (cost=0.42..86.46 rows=21 width=101)
                                      ->  Index Scan using transactions_to_created_idx on transactions t  (cost=0.42..410.16 rows=100 width=101)
                                            Index Cond: (to_account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid)

--- Q3 direction=out (q3-out)
Limit  (cost=153.41..153.46 rows=21 width=135)
  ->  Sort  (cost=153.41..153.46 rows=21 width=135)
        Sort Key: t.created_at DESC, t.id DESC
        ->  Hash Join  (cost=119.96..152.94 rows=21 width=135)
              Hash Cond: (a.id = t.to_account_id)
              ->  Seq Scan on accounts a  (cost=0.00..29.02 rows=1002 width=33)
              ->  Hash  (cost=119.69..119.69 rows=21 width=118)
                    ->  Hash Right Join  (cost=86.73..119.69 rows=21 width=118)
                          Hash Cond: (f.id = t.from_account_id)
                          ->  Seq Scan on accounts f  (cost=0.00..29.02 rows=1002 width=33)
                          ->  Hash  (cost=86.46..86.46 rows=21 width=101)
                                ->  Limit  (cost=0.42..86.46 rows=21 width=101)
                                      ->  Index Scan using transactions_from_created_idx on transactions t  (cost=0.42..410.17 rows=100 width=101)
                                            Index Cond: (from_account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid)

--- Q3 no direction (q3-all)
Limit  (cost=1.40..203.67 rows=21 width=135)
  ->  Nested Loop  (cost=1.40..405.94 rows=42 width=135)
        ->  Nested Loop Left Join  (cost=1.12..289.65 rows=42 width=118)
              ->  Merge Append  (cost=0.84..173.36 rows=42 width=101)
                    Sort Key: t.created_at DESC, t.id DESC
                    ->  Limit  (cost=0.42..86.46 rows=21 width=101)
                          ->  Index Scan using transactions_from_created_idx on transactions t  (cost=0.42..410.17 rows=100 width=101)
                                Index Cond: (from_account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid)
                    ->  Limit  (cost=0.42..86.46 rows=21 width=101)
                          ->  Index Scan using transactions_to_created_idx on transactions t_1  (cost=0.42..410.16 rows=100 width=101)
                                Index Cond: (to_account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid)
              ->  Index Scan using accounts_pkey on accounts f  (cost=0.28..2.77 rows=1 width=33)
                    Index Cond: (id = t.from_account_id)
        ->  Index Scan using accounts_pkey on accounts a  (cost=0.28..2.77 rows=1 width=33)
              Index Cond: (id = t.to_account_id)

--- Q3 no direction, next page (q3-all-next)
Limit  (cost=1.40..203.10 rows=21 width=135)
  ->  Nested Loop  (cost=1.40..404.81 rows=42 width=135)
        ->  Nested Loop Left Join  (cost=1.12..288.52 rows=42 width=118)
              ->  Merge Append  (cost=0.84..172.23 rows=42 width=101)
                    Sort Key: t.created_at DESC, t.id DESC
                    ->  Limit  (cost=0.42..85.90 rows=21 width=101)
                          ->  Index Scan using transactions_from_created_idx on transactions t  (cost=0.42..322.00 rows=79 width=101)
                                Index Cond: ((from_account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid) AND (ROW(created_at, id) < ROW('2026-02-26 03:05:00+00'::timestamp with time zone, '00000000-0000-0000-0000-000000000000'::uuid)))
                    ->  Limit  (cost=0.42..85.90 rows=21 width=101)
                          ->  Index Scan using transactions_to_created_idx on transactions t_1  (cost=0.42..321.99 rows=79 width=101)
                                Index Cond: ((to_account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid) AND (ROW(created_at, id) < ROW('2026-02-26 03:05:00+00'::timestamp with time zone, '00000000-0000-0000-0000-000000000000'::uuid)))
              ->  Index Scan using accounts_pkey on accounts f  (cost=0.28..2.77 rows=1 width=33)
                    Index Cond: (id = t.from_account_id)
        ->  Index Scan using accounts_pkey on accounts a  (cost=0.28..2.77 rows=1 width=33)
              Index Cond: (id = t.to_account_id)

--- N2 first page (n2-first)
Limit  (cost=74.98..75.03 rows=21 width=86)
  ->  Sort  (cost=74.98..75.04 rows=22 width=86)
        Sort Key: created_at DESC, id DESC
        ->  Bitmap Heap Scan on notifications  (cost=4.46..74.49 rows=22 width=86)
              Recheck Cond: (account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid)
              ->  Bitmap Index Scan on notifications_account_created_idx  (cost=0.00..4.45 rows=22 width=0)
                    Index Cond: (account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid)

--- N2 next page (n2-next)
Limit  (cost=75.15..75.20 rows=21 width=86)
  ->  Sort  (cost=75.15..75.20 rows=22 width=86)
        Sort Key: created_at DESC, id DESC
        ->  Bitmap Heap Scan on notifications  (cost=4.51..74.66 rows=22 width=86)
              Recheck Cond: ((account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid) AND (ROW(created_at, id) < ROW('2026-02-26 03:05:00+00'::timestamp with time zone, '00000000-0000-0000-0000-000000000000'::uuid)))
              ->  Bitmap Index Scan on notifications_account_created_idx  (cost=0.00..4.51 rows=22 width=0)
                    Index Cond: ((account_id = '8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e'::uuid) AND (ROW(created_at, id) < ROW('2026-02-26 03:05:00+00'::timestamp with time zone, '00000000-0000-0000-0000-000000000000'::uuid)))

rolled back; rows now: 107
```

## Where the contract won over the MSW mock

| Where | MSW mock (`frontend/src/mocks/db.ts`) | Built |
|---|---|---|
| Cursors (Q1, Q3, N2) | offset numbers as strings; any integer accepted | opaque keyset cursor (brief 4.6, item 4); malformed or from another route is 422. The UI only passes cursors back, so nothing changes for it |
| Q1 order | the replica map's insertion order | `ORDER BY created_at, id` (brief 4.6) |
| Q6 rows | joined with commas, no quoting | Python `csv`: a reference holding a comma or a quote is quoted (RFC 4180) |
| Q6 truncation | not implemented | stops at 10,000 rows with `# truncated at 10000 rows` (README rule 12, G6) |
| N1 message | `<sender name> sent you RM 12.34` | `Received RM 12.34` (CC-106, item 2: `_LOCK` unchanged) |
| N3 target in another account | 422 | 422, the same |
| T2 existence | inside the mock's own state | `SELECT ... FOR UPDATE` first (brief 4.9); README rule 2 words it as `UPDATE ... RETURNING` touching zero rows. Same outcome: 404, nothing written (CC-117) |

Same in both: Q3 and Q7 return 404 for an unknown account; Q5 `money_in` includes top-ups; Q6 `from` after `to` gives an empty file; N2 for an unknown account is an empty page.

## One line of each new or reshaped event

Produced through the apps with the unit-test fakes (`sample_events.py`), with `X-Run-Id: r-20261109T150000Z-abcd`. `query.refused` cannot happen on the cluster unless the routing is broken, so it comes from the fake; the others have the same shape when produced against the cluster.

```
{"event_id":"f6222617-a794-4ada-8f64-209cef0519dd","schema_version":1,"event_type":"query.refused","emitted_at":"2026-11-09T15:18:25.550688Z","service":"query","run_id":"r-20261109T150000Z-abcd","request_id":"8b10e1fa-753d-4bac-b23c-73be30077156","attrs":{"route":"q2","server":"10.244.0.12/32"}}
{"event_id":"aa517395-ad37-4148-b5f2-05b5c1f226e8","schema_version":1,"event_type":"notification.dropped","emitted_at":"2026-11-09T15:18:25.557338Z","service":"transaction","run_id":"r-20261109T150000Z-abcd","request_id":"cc8c3d4f-4346-4cbf-89df-80464a2ae2fe","attrs":{"reason":"connect","exception":"ConnectError","status":null}}
{"event_id":"ce20327d-013e-47ef-8947-856cb6ee2a9e","schema_version":1,"event_type":"transfer.failed","emitted_at":"2026-11-09T15:18:25.561833Z","service":"transaction","run_id":"r-20261109T150000Z-abcd","request_id":"137eaea8-d0ed-44f7-a1c5-753a7b7f72c3","attrs":{"code":"DB_UNAVAILABLE","phase":"acquire","exception":"TimeoutError","sqlstate":null,"pool_size":10,"pool_idle":0,"pool_max":10}}
{"event_id":"70f39da9-2a93-40f7-b37b-5b35548c6afe","schema_version":1,"event_type":"topup.rejected","emitted_at":"2026-11-09T15:18:25.565533Z","service":"transaction","run_id":"r-20261109T150000Z-abcd","request_id":"e779e667-645e-4bb9-acff-027bc83d3cad","attrs":{"code":"ACCOUNT_NOT_FOUND"}}
{"event_id":"5b049a6d-6ed2-4d21-bd8e-065b1d601638","schema_version":1,"event_type":"topup.failed","emitted_at":"2026-11-09T15:18:25.569494Z","service":"transaction","run_id":"r-20261109T150000Z-abcd","request_id":"c5f9b716-d013-4cfc-ab10-4323a610508a","attrs":{"code":"DB_UNAVAILABLE","phase":"query","exception":"AdminShutdownError","sqlstate":"57P01","pool_size":1,"pool_idle":0,"pool_max":10}}
{"event_id":"f4851fe8-48af-4202-b12c-57b124b33e1f","schema_version":1,"event_type":"db.failed","emitted_at":"2026-11-09T15:18:25.574140Z","service":"account","run_id":"r-20261109T150000Z-abcd","request_id":"4611e9aa-6551-4b0b-9739-fbcf706d2257","attrs":{"route":"a2","code":"DB_UNAVAILABLE","phase":"query","exception":"QueryCanceledError","sqlstate":"57014","pool_size":4,"pool_idle":3,"pool_max":10}}
```

`reset.completed` and `reset.failed` are in the stop 1 report.

## /metrics after one request per service

The four services as local processes against the dev cluster (ports 8031 to 8034, Query without the writer password), one read-only request each, then `GET /metrics/`. Only `wallet_*` and `notifications_*` series are shown, without `# HELP`/`# TYPE` lines and without histogram buckets other than `+Inf`. The labelled counters (`wallet_db_errors_total`, `wallet_upstream_errors_total`, `wallet_query_refused_total`, `notifications_dropped_total`) export only their `# HELP` and `# TYPE` lines until a label value first occurs, so they show no series here.

```
=== account: GET /api/accounts/584ec786-7bec-5d9a-8f43-9d79694ad5b6 -> 200
wallet_requests_total{route="/healthz",status="200"} 1.0
wallet_requests_total{route="/api/accounts/{account_id}",status="200"} 1.0
wallet_request_seconds_bucket{le="+Inf",route="/healthz"} 1.0
wallet_request_seconds_count{route="/healthz"} 1.0
wallet_request_seconds_sum{route="/healthz"} 0.000914399977773428
wallet_request_seconds_bucket{le="+Inf",route="/api/accounts/{account_id}"} 1.0
wallet_request_seconds_count{route="/api/accounts/{account_id}"} 1.0
wallet_request_seconds_sum{route="/api/accounts/{account_id}"} 0.07375260000117123
wallet_events_dropped_total 0.0
=== transaction: GET /api/transactions/00000000-0000-4000-8000-000000000000 -> 404
wallet_requests_total{route="/healthz",status="200"} 1.0
wallet_requests_total{route="/api/transactions/{transaction_id}",status="404"} 1.0
wallet_request_seconds_bucket{le="+Inf",route="/healthz"} 1.0
wallet_request_seconds_count{route="/healthz"} 1.0
wallet_request_seconds_sum{route="/healthz"} 0.000817399937659502
wallet_request_seconds_bucket{le="+Inf",route="/api/transactions/{transaction_id}"} 1.0
wallet_request_seconds_count{route="/api/transactions/{transaction_id}"} 1.0
wallet_request_seconds_sum{route="/api/transactions/{transaction_id}"} 0.07012570020742714
wallet_events_dropped_total 0.0
=== query: GET /api/query/accounts/584ec786-7bec-5d9a-8f43-9d79694ad5b6 -> 200
wallet_requests_total{route="/healthz",status="200"} 1.0
wallet_requests_total{route="/api/query/accounts/{account_id}",status="200"} 1.0
wallet_request_seconds_bucket{le="+Inf",route="/healthz"} 1.0
wallet_request_seconds_count{route="/healthz"} 1.0
wallet_request_seconds_sum{route="/healthz"} 0.0007855999283492565
wallet_request_seconds_bucket{le="+Inf",route="/api/query/accounts/{account_id}"} 1.0
wallet_request_seconds_count{route="/api/query/accounts/{account_id}"} 1.0
wallet_request_seconds_sum{route="/api/query/accounts/{account_id}"} 0.11859699990600348
wallet_events_dropped_total 0.0
=== notification: GET /api/notifications?account_id=584ec786-7bec-5d9a-8f43-9d79694ad5b6 -> 200
wallet_requests_total{route="/healthz",status="200"} 1.0
wallet_requests_total{route="/api/notifications",status="200"} 1.0
wallet_request_seconds_bucket{le="+Inf",route="/healthz"} 1.0
wallet_request_seconds_count{route="/healthz"} 1.0
wallet_request_seconds_sum{route="/healthz"} 0.0006059000734239817
wallet_request_seconds_bucket{le="+Inf",route="/api/notifications"} 1.0
wallet_request_seconds_count{route="/api/notifications"} 1.0
wallet_request_seconds_sum{route="/api/notifications"} 0.1134885000064969
wallet_events_dropped_total 0.0
```

**For the infrastructure brief:** `/metrics` answers `307` to `/metrics/` (the prometheus-client ASGI app is mounted, as in step 3). Prometheus follows redirects by default, but the scrape path should be `/metrics/`.

## Test counts

| Suite | Result |
|---|---|
| Services, unit only | 333 passed, 32 skipped (181 at stop 1) |
| Services with `WALLET_DB_TESTS=1` | 365 passed in 144 s |
| Contract | 195 passed |
| `git diff --stat contract-v0.3.0 HEAD -- contract/` | empty |

New database tests in Phase B: `test_query.py` (9: the Query Service on `wallet_ro`, and the Q SQL against rolled-back rows, including a row at 23:30 UTC on 31 October that Kuala Lumpur puts in November), `test_notification.py` (5, rolled back), `test_end_to_end.py` (1: A1, T2, T1, T3, N2, N3 and Q2 across the four services as processes).

## For review

1. **Deviation candidates (project rule 8):** CC-113, the request clock now stops at the last body chunk and the request is counted there; CC-116, T1 schedules one background task per new transfer, outside its measured time but on the same event loop.
2. **CC-112:** `transfer.failed` for `phase="existence_check"` carries the three pool keys as null, so the event has one shape. The alternative is to omit them.
3. **CC-116 finding:** the keep-alive failure needs the next request to be in flight when the task raises. With a pause, uvicorn closes the idle connection and httpx opens a new one silently. The guard test sends the second request at once, and a control on the same harness shows the failure.
4. **N2's count:** page and unread count are two statements, so the count can be one ahead of the page if a notice lands between them (CC-115).
