import type { components } from "../api/schema";
import { formatMoney, TOPUP_CAP_SEN } from "../lib/money";
import { FIXTURE_IDS, SEED_ACCOUNTS, seedNotificationId, seedTransactions } from "./fixtures";

type Schemas = components["schemas"];
export type ErrorCode = Schemas["ErrorCode"];
export type View = "primary" | "replica";
export type DbResult<T> =
  | { ok: true; status: 200 | 201; body: T }
  | { ok: false; status: 404 | 409 | 422; code: ErrorCode; message: string };

type AccountRow = { id: string; ownerName: string; balanceSen: bigint; createdAt: string; updatedAt: string };
type TxRow = {
  id: string;
  kind: "transfer" | "topup";
  fromAccountId: string | null;
  toAccountId: string;
  amountSen: bigint;
  reference: string | null;
  createdAt: string;
};
type NotificationRow = { id: string; accountId: string; transactionId: string; message: string; amountSen: bigint; read: boolean; createdAt: string };
type State = { accounts: Map<string, AccountRow>; transactions: TxRow[] };
type IdempotencyRecord = { payload: string; body: unknown };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUEST_AMOUNT = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/;
const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const TIME_ZONE = "Asia/Kuala_Lumpur";
const klMonth = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit" });
const klDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Sen to the wire format of a response: 4 decimals, like NUMERIC(19,4). */
export const senToWire = (sen: bigint): string => `${(sen / 100n).toString()}.${(sen % 100n).toString().padStart(2, "0")}00`;

/** A request amount: a string with at most 2 decimals, above zero. JSON numbers are rejected (contract rule 1). */
const parseRequestAmount = (value: unknown): bigint | null => {
  if (typeof value !== "string") return null;
  const match = REQUEST_AMOUNT.exec(value);
  if (!match) return null;
  const sen = BigInt(match[1] ?? "0") * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return sen > 0n ? sen : null;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const invalid = <T>(message: string): DbResult<T> => ({ ok: false, status: 422, code: "VALIDATION_ERROR", message });
const notFound = <T>(code: ErrorCode, message: string): DbResult<T> => ({ ok: false, status: 404, code, message });
const cloneState = (state: State): State => ({
  accounts: new Map([...state.accounts].map(([id, row]) => [id, { ...row }])),
  transactions: state.transactions.map((row) => ({ ...row })),
});
const newestFirst = <T extends { createdAt: string; id: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => (a.createdAt === b.createdAt ? b.id.localeCompare(a.id) : b.createdAt.localeCompare(a.createdAt)));

/** Offset cursors. The UI treats them as opaque and only passes them back. */
const paginate = <T>(rows: T[], limit: number, cursor: string | null): { items: T[]; next_cursor: string | null } | null => {
  const offset = cursor === null ? 0 : parseInt(cursor, 10);
  if (!Number.isInteger(offset) || offset < 0) return null;
  return { items: rows.slice(offset, offset + limit), next_cursor: offset + limit < rows.length ? String(offset + limit) : null };
};

export const createMockDb = () => {
  // Strictly increasing timestamps, so two writes in one millisecond still order correctly.
  let lastMs = 0;
  const tick = (): string => {
    lastMs = Math.max(Date.now(), lastMs + 1);
    return new Date(lastMs).toISOString();
  };

  const nowMs = Date.now();
  const seedTime = new Date(nowMs - 60 * 24 * 3_600_000).toISOString();
  const primary: State = {
    accounts: new Map(
      SEED_ACCOUNTS.map((seed) => [seed.id, { id: seed.id, ownerName: seed.ownerName, balanceSen: seed.balanceSen, createdAt: seedTime, updatedAt: seedTime }]),
    ),
    transactions: seedTransactions(nowMs).map((seed) => ({
      id: seed.id,
      kind: seed.kind,
      fromAccountId: seed.fromAccountId,
      toAccountId: seed.toAccountId,
      amountSen: seed.amountSen,
      reference: seed.reference,
      createdAt: new Date(seed.createdAtMs).toISOString(),
    })),
  };
  const ownerName = (id: string | null): string | null => (id === null ? null : (primary.accounts.get(id)?.ownerName ?? null));
  // One notification per transfer Aisyah received; the two newest start unread.
  const notificationRows: NotificationRow[] = newestFirst(
    primary.transactions.filter((row) => row.kind === "transfer" && row.toAccountId === FIXTURE_IDS.aisyah),
  ).map((row, index) => ({
    id: seedNotificationId(index),
    accountId: row.toAccountId,
    transactionId: row.id,
    message: `${ownerName(row.fromAccountId) ?? "Someone"} sent you ${formatMoney(senToWire(row.amountSen))}`,
    amountSen: row.amountSen,
    read: index >= 2,
    createdAt: row.createdAt,
  }));
  const idempotency = new Map<string, IdempotencyRecord>();
  let replica = cloneState(primary);
  let replicaPaused = false;

  const stateFor = (view: View): State => (view === "primary" ? primary : replica);
  const syncReplica = (): void => {
    if (!replicaPaused) replica = cloneState(primary);
  };

  const toAccount = (row: AccountRow): Schemas["Account"] => ({
    id: row.id,
    owner_name: row.ownerName,
    currency: "MYR",
    balance: senToWire(row.balanceSen),
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  });

  const toTransaction = (row: TxRow, state: State): Schemas["Transaction"] => ({
    id: row.id,
    kind: row.kind,
    from_account_id: row.fromAccountId,
    from_name: row.fromAccountId === null ? null : (state.accounts.get(row.fromAccountId)?.ownerName ?? null),
    to_account_id: row.toAccountId,
    to_name: state.accounts.get(row.toAccountId)?.ownerName ?? "",
    amount: senToWire(row.amountSen),
    reference: row.reference,
    created_at: row.createdAt,
  });

  const historyRow = (row: TxRow, accountId: string, state: State): Schemas["HistoryRow"] => {
    const direction: Schemas["HistoryDirection"] = row.kind === "topup" ? "topup" : row.fromAccountId === accountId ? "sent" : "received";
    const counterpartyId = direction === "topup" ? null : direction === "sent" ? row.toAccountId : row.fromAccountId;
    return {
      id: row.id,
      direction,
      counterparty_id: counterpartyId,
      counterparty_name: counterpartyId === null ? null : (state.accounts.get(counterpartyId)?.ownerName ?? null),
      amount: senToWire(row.amountSen),
      reference: row.reference,
      created_at: row.createdAt,
    };
  };

  const involving = (state: State, accountId: string): TxRow[] =>
    state.transactions.filter((row) => row.fromAccountId === accountId || row.toAccountId === accountId);

  /** Idempotency (contract rule 4): the same ID and payload returns 200 and the original body. */
  const replay = <T>(id: string, payload: string): DbResult<T> | null => {
    const record = idempotency.get(id);
    if (!record) return null;
    if (record.payload !== payload) {
      return { ok: false, status: 409, code: "IDEMPOTENCY_CONFLICT", message: "This ID was already used with a different payload." };
    }
    return { ok: true, status: 200, body: record.body as T };
  };

  const transfer = (input: unknown): DbResult<Schemas["Transfer"]> => {
    if (!isRecord(input) || !isUuid(input.id) || !isUuid(input.from_account_id) || !isUuid(input.to_account_id)) {
      return invalid("id, from_account_id and to_account_id must be UUIDs.");
    }
    const amountSen = parseRequestAmount(input.amount);
    if (amountSen === null) return invalid("amount must be a decimal string above 0 with at most 2 decimals.");
    const reference = input.reference ?? null;
    if (reference !== null && (typeof reference !== "string" || reference.length > 140)) return invalid("reference must be at most 140 characters.");
    const payload = JSON.stringify(["transfer", input.from_account_id, input.to_account_id, amountSen.toString(), reference]);
    const repeated = replay<Schemas["Transfer"]>(input.id, payload);
    if (repeated) return repeated;
    if (input.from_account_id === input.to_account_id) {
      return { ok: false, status: 422, code: "SAME_ACCOUNT", message: "Sender and receiver are the same account." };
    }
    const from = primary.accounts.get(input.from_account_id);
    const to = primary.accounts.get(input.to_account_id);
    if (!from || !to) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
    if (from.balanceSen < amountSen) return { ok: false, status: 422, code: "INSUFFICIENT_FUNDS", message: "Not enough money in the sending account." };
    // Critical: one "transaction" in the mock too: deduct, credit and record together.
    const at = tick();
    from.balanceSen -= amountSen;
    to.balanceSen += amountSen;
    from.updatedAt = at;
    to.updatedAt = at;
    primary.transactions.push({ id: input.id, kind: "transfer", fromAccountId: from.id, toAccountId: to.id, amountSen, reference, createdAt: at });
    notificationRows.push({
      id: crypto.randomUUID(),
      accountId: to.id,
      transactionId: input.id,
      message: `${from.ownerName} sent you ${formatMoney(senToWire(amountSen))}`,
      amountSen,
      read: false,
      createdAt: at,
    });
    const body: Schemas["Transfer"] = {
      id: input.id,
      from_account_id: from.id,
      to_account_id: to.id,
      amount: senToWire(amountSen),
      reference,
      from_balance_after: senToWire(from.balanceSen),
      updated_at: at,
      created_at: at,
    };
    idempotency.set(input.id, { payload, body });
    syncReplica();
    return { ok: true, status: 201, body };
  };

  const topup = (input: unknown): DbResult<Schemas["TopUp"]> => {
    if (!isRecord(input) || !isUuid(input.id) || !isUuid(input.account_id)) return invalid("id and account_id must be UUIDs.");
    const amountSen = parseRequestAmount(input.amount);
    if (amountSen === null) return invalid("amount must be a decimal string above 0 with at most 2 decimals.");
    if (amountSen > TOPUP_CAP_SEN) return invalid("top-up amount must not exceed 10000.00");
    const payload = JSON.stringify(["topup", input.account_id, amountSen.toString()]);
    const repeated = replay<Schemas["TopUp"]>(input.id, payload);
    if (repeated) return repeated;
    const account = primary.accounts.get(input.account_id);
    if (!account) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
    const at = tick();
    account.balanceSen += amountSen;
    account.updatedAt = at;
    primary.transactions.push({ id: input.id, kind: "topup", fromAccountId: null, toAccountId: account.id, amountSen, reference: null, createdAt: at });
    const body: Schemas["TopUp"] = {
      id: input.id,
      account_id: account.id,
      amount: senToWire(amountSen),
      balance_after: senToWire(account.balanceSen),
      updated_at: at,
      created_at: at,
    };
    idempotency.set(input.id, { payload, body });
    syncReplica();
    return { ok: true, status: 201, body };
  };

  const createAccount = (input: unknown): DbResult<Schemas["Account"]> => {
    if (!isRecord(input)) return invalid("Body must be a JSON object.");
    const name = input.owner_name;
    if (typeof name !== "string" || name.length < 1 || name.length > 80) return invalid("owner_name must be 1 to 80 characters.");
    if (input.currency !== undefined && input.currency !== "MYR") return invalid("currency must be MYR.");
    const clientId = input.id ?? null;
    if (clientId !== null && !isUuid(clientId)) return invalid("id must be a UUID.");
    const payload = JSON.stringify(["account", name]);
    if (clientId !== null) {
      const repeated = replay<Schemas["Account"]>(clientId, payload);
      if (repeated) return repeated;
    }
    const at = tick();
    const row: AccountRow = { id: clientId ?? crypto.randomUUID(), ownerName: name, balanceSen: 0n, createdAt: at, updatedAt: at };
    primary.accounts.set(row.id, row);
    const body = toAccount(row);
    if (clientId !== null) idempotency.set(clientId, { payload, body });
    syncReplica();
    return { ok: true, status: 201, body };
  };

  return {
    transfer,
    topup,
    createAccount,
    /** replica-lag (Task 2): writes stop reaching the replica until it resumes. */
    setReplicaPaused: (paused: boolean): void => {
      replicaPaused = paused;
      syncReplica();
    },
    getAccount: (id: string, view: View): Schemas["Account"] | undefined => {
      const row = stateFor(view).accounts.get(id);
      return row ? toAccount(row) : undefined;
    },
    getTransaction: (id: string, view: View): Schemas["Transaction"] | undefined => {
      const state = stateFor(view);
      const row = state.transactions.find((candidate) => candidate.id === id);
      return row ? toTransaction(row, state) : undefined;
    },
    listAccounts: (limit: number, cursor: string | null, q: string | null = null): DbResult<Schemas["AccountSummaryPage"]> => {
      // q matches like the Query Service: any part of the name, ignoring case, as plain text.
      const needle = q?.toLowerCase() ?? null;
      const rows = [...replica.accounts.values()]
        .filter((row) => needle === null || row.ownerName.toLowerCase().includes(needle))
        .map((row): Schemas["AccountSummary"] => ({ id: row.id, owner_name: row.ownerName, currency: "MYR" }));
      const page = paginate(rows, limit, cursor);
      return page ? { ok: true, status: 200, body: page } : invalid("Bad cursor.");
    },
    history: (accountId: string, direction: "in" | "out" | null, limit: number, cursor: string | null): DbResult<Schemas["HistoryPage"]> => {
      if (!replica.accounts.has(accountId)) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
      const rows = newestFirst(involving(replica, accountId))
        .map((row) => historyRow(row, accountId, replica))
        .filter((row) => direction === null || (direction === "out" ? row.direction === "sent" : row.direction !== "sent"));
      const page = paginate(rows, limit, cursor);
      return page ? { ok: true, status: 200, body: page } : invalid("Bad cursor.");
    },
    summary: (accountId: string, month: string): DbResult<Schemas["MonthSummary"]> => {
      if (!replica.accounts.has(accountId)) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
      let inSen = 0n;
      let outSen = 0n;
      for (const row of involving(replica, accountId)) {
        if (klMonth.format(new Date(row.createdAt)) !== month) continue;
        if (row.fromAccountId === accountId) outSen += row.amountSen;
        else inSen += row.amountSen;
      }
      return { ok: true, status: 200, body: { account_id: accountId, month, money_in: senToWire(inSen), money_out: senToWire(outSen), time_zone: TIME_ZONE } };
    },
    recipients: (accountId: string, limit: number): DbResult<Schemas["RecipientList"]> => {
      if (!replica.accounts.has(accountId)) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
      const seen = new Map<string, Schemas["Recipient"]>();
      for (const row of newestFirst(replica.transactions)) {
        if (row.kind !== "transfer" || row.fromAccountId !== accountId || seen.has(row.toAccountId)) continue;
        seen.set(row.toAccountId, { account_id: row.toAccountId, owner_name: replica.accounts.get(row.toAccountId)?.ownerName ?? "", last_sent_at: row.createdAt });
      }
      return { ok: true, status: 200, body: { items: [...seen.values()].slice(0, limit) } };
    },
    exportCsv: (accountId: string, from: string, to: string): DbResult<string> => {
      if (!DATE.test(from) || !DATE.test(to)) return invalid("from and to must be dates (YYYY-MM-DD).");
      if (!replica.accounts.has(accountId)) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
      const lines = newestFirst(involving(replica, accountId))
        .filter((row) => {
          const day = klDate.format(new Date(row.createdAt));
          return day >= from && day <= to;
        })
        .map((row) => historyRow(row, accountId, replica))
        .map((row) => [row.id, row.created_at, row.direction, row.counterparty_id ?? "", row.counterparty_name ?? "", row.amount, row.reference ?? ""].join(","));
      return { ok: true, status: 200, body: ["id,created_at,direction,counterparty_id,counterparty_name,amount,reference", ...lines].join("\n") };
    },
    notifications: (accountId: string, limit: number, cursor: string | null): DbResult<Schemas["NotificationPage"]> => {
      const rows = newestFirst(notificationRows.filter((row) => row.accountId === accountId)).map(
        (row): Schemas["Notification"] => ({
          id: row.id,
          account_id: row.accountId,
          transaction_id: row.transactionId,
          message: row.message,
          amount: senToWire(row.amountSen),
          read: row.read,
          created_at: row.createdAt,
        }),
      );
      const page = paginate(rows, limit, cursor);
      if (!page) return invalid("Bad cursor.");
      return { ok: true, status: 200, body: { ...page, unread_count: rows.filter((row) => !row.read).length } };
    },
    markRead: (accountId: string, upToId: string): DbResult<Schemas["MarkReadResult"]> => {
      const target = notificationRows.find((row) => row.id === upToId && row.accountId === accountId);
      if (!target) return invalid("up_to_id is not a notification of this account.");
      for (const row of notificationRows) {
        if (row.accountId === accountId && row.createdAt <= target.createdAt) row.read = true;
      }
      const unread = notificationRows.filter((row) => row.accountId === accountId && !row.read).length;
      return { ok: true, status: 200, body: { account_id: accountId, unread_count: unread } };
    },
  };
};

export type MockDb = ReturnType<typeof createMockDb>;
