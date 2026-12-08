/** A seed account the supervisors use for their own transfers during a demo run (D374). */
export type DemoAccount = {
  /** The seed number n; the ID is wallet_contract.seed.seed_account_id(n). */
  readonly n: 998 | 999 | 1000;
  readonly label: string;
  readonly id: string;
};

/** The three seed accounts, in order. IDs copied from docs/checkpoints/demo-b0.md, Section 5 item 7. */
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { n: 998, label: "Account 998", id: "fd2fc20f-ac9a-5319-9f2a-4b1d98c9ad61" },
  { n: 999, label: "Account 999", id: "7325bf74-031f-50d2-bace-c613bb68203f" },
  { n: 1000, label: "Account 1000", id: "584ec786-7bec-5d9a-8f43-9d79694ad5b6" },
];
