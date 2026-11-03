-- 001_core: accounts and transactions (brief P4-S3, B1). Applied by db-init as wallet_owner.
-- Applied migrations are never edited: db-init compares each file's SHA-256 with schema_migrations.

CREATE TABLE accounts (
  id          uuid PRIMARY KEY,
  owner_name  text NOT NULL CHECK (char_length(owner_name) BETWEEN 1 AND 80),
  currency    char(3) NOT NULL DEFAULT 'MYR',
  balance     numeric(19,4) NOT NULL CHECK (balance >= 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Every row is money that moved (D26). Owner names are joined at query time, never stored here.
CREATE TABLE transactions (
  id                  uuid PRIMARY KEY,
  kind                text NOT NULL CHECK (kind IN ('transfer', 'topup')),
  from_account_id     uuid REFERENCES accounts (id),
  to_account_id       uuid NOT NULL REFERENCES accounts (id),
  amount              numeric(19,4) NOT NULL CHECK (amount > 0),
  currency            char(3) NOT NULL DEFAULT 'MYR',
  reference           text CHECK (reference IS NULL OR char_length(reference) <= 140),
  from_balance_after  numeric(19,4),
  to_balance_after    numeric(19,4) NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'transfer') = (from_account_id IS NOT NULL)),
  CHECK (from_account_id IS DISTINCT FROM to_account_id)
);

-- No DELETE grant to anyone.
GRANT SELECT, INSERT, UPDATE ON accounts, transactions TO wallet_writer;
GRANT SELECT ON accounts, transactions TO wallet_reader;
