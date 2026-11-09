-- 002_notifications_and_indexes: the Notification Service table and the history indexes (brief P4-S6, 4.1; D189).
-- Applied by db-init as wallet_owner, inside one transaction, so no index is built CONCURRENTLY.
-- Applied migrations are never edited: db-init compares each file's SHA-256 with schema_migrations.

-- One notice per (transaction, receiving account). N1 inserts with ON CONFLICT DO NOTHING (D187).
CREATE TABLE notifications (
  id              uuid PRIMARY KEY,
  account_id      uuid NOT NULL REFERENCES accounts (id),
  transaction_id  uuid NOT NULL REFERENCES transactions (id),
  message         text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 280),
  amount          numeric(19,4) NOT NULL CHECK (amount > 0),
  currency        char(3) NOT NULL DEFAULT 'MYR',
  read_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (transaction_id, account_id)
);

-- No DELETE grant to anyone. The reset truncates as wallet_owner, the table's owner (D190).
GRANT SELECT, INSERT, UPDATE ON notifications TO wallet_writer;
GRANT SELECT ON notifications TO wallet_reader;

-- Q1: accounts in (created_at, id) order, keyset on the same pair.
CREATE INDEX accounts_created_at_id_idx ON accounts (created_at, id);

-- Q3 direction=out, Q4/Q5/Q7 sent side: an account's sent transfers, newest first. Top-ups have no sender.
CREATE INDEX transactions_from_created_idx ON transactions (from_account_id, created_at DESC, id DESC)
  WHERE from_account_id IS NOT NULL;

-- Q3 direction=in, Q5/Q7 received side: received transfers and top-ups, newest first.
CREATE INDEX transactions_to_created_idx ON transactions (to_account_id, created_at DESC, id DESC);

-- N2 newest first with keyset, N3's "at or before up_to_id" update and the unread count.
CREATE INDEX notifications_account_created_idx ON notifications (account_id, created_at DESC, id DESC);
