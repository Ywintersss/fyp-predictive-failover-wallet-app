/**
 * Seed data for the mock API (brief 8.1 step 1): one active account with history, accounts to
 * send to, and notifications. Times are relative to "now" so this month's totals are never empty.
 */
export const FIXTURE_IDS = {
  aisyah: "4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b60",
  daniel: "9e2d7a14-3c85-4f06-b1a7-52c8e0f4d913",
  mei: "c3a85e70-1b24-4d9f-8e63-0a7b5c2d1f48",
  ravi: "71f4b2c9-8d06-4e3a-a5b1-6c9e2f0d8a37",
  hana: "e6c0d3a8-5f17-4b92-8d4e-3a1b9c7f2e05",
} as const;

export type SeedAccount = { id: string; ownerName: string; balanceSen: bigint };
export type SeedTransaction = {
  id: string;
  kind: "transfer" | "topup";
  fromAccountId: string | null;
  toAccountId: string;
  amountSen: bigint;
  reference: string | null;
  createdAtMs: number;
};

export const SEED_ACCOUNTS: readonly SeedAccount[] = [
  { id: FIXTURE_IDS.aisyah, ownerName: "Aisyah Rahman", balanceSen: 125_000n },
  { id: FIXTURE_IDS.daniel, ownerName: "Daniel Tan", balanceSen: 83_050n },
  { id: FIXTURE_IDS.mei, ownerName: "Mei Ling Wong", balanceSen: 210_000n },
  { id: FIXTURE_IDS.ravi, ownerName: "Ravi Kumar", balanceSen: 4_525n },
  { id: FIXTURE_IDS.hana, ownerName: "Nur Hana", balanceSen: 0n },
  // Seed accounts 998, 999 and 1000 for the demo lane (D374); IDs from plan 11.2 item 5.
  { id: "fd2fc20f-ac9a-5319-9f2a-4b1d98c9ad61", ownerName: "Seed account 998", balanceSen: 1_000_000n },
  { id: "7325bf74-031f-50d2-bace-c613bb68203f", ownerName: "Seed account 999", balanceSen: 1_000_000n },
  { id: "584ec786-7bec-5d9a-8f43-9d79694ad5b6", ownerName: "Seed account 1000", balanceSen: 1_000_000n },
];

const HOUR_MS = 3_600_000;
const seedId = (prefix: string, index: number): string => `${prefix}-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;

/** 24 rows for Aisyah, one every 30 hours going back: received, sent, top-up, sent. */
export const seedTransactions = (nowMs: number): SeedTransaction[] =>
  Array.from({ length: 24 }, (_, index): SeedTransaction => {
    const createdAtMs = nowMs - (index + 1) * 30 * HOUR_MS;
    const id = seedId("00000000", index);
    switch (index % 4) {
      case 0:
        return { id, kind: "transfer", fromAccountId: FIXTURE_IDS.daniel, toAccountId: FIXTURE_IDS.aisyah, amountSen: 12_000n, reference: "Dinner", createdAtMs };
      case 1:
        return { id, kind: "transfer", fromAccountId: FIXTURE_IDS.aisyah, toAccountId: FIXTURE_IDS.mei, amountSen: 4_550n, reference: "Groceries", createdAtMs };
      case 2:
        return { id, kind: "topup", fromAccountId: null, toAccountId: FIXTURE_IDS.aisyah, amountSen: 20_000n, reference: null, createdAtMs };
      default:
        return { id, kind: "transfer", fromAccountId: FIXTURE_IDS.aisyah, toAccountId: FIXTURE_IDS.ravi, amountSen: 1_500n, reference: null, createdAtMs };
    }
  });

/** Notification IDs for the received rows. */
export const seedNotificationId = (index: number): string => seedId("10000000", index);
