import { Link } from "react-router";
import type { components } from "../api/schema";
import { AmountText } from "../components/data/AmountText";
import type { Column } from "../components/data/DataTable";
import { StatusBadge } from "../components/data/StatusBadge";
import { Timestamp } from "../components/data/Timestamp";
import type { ReceiptLinkState } from "./receiptState";

export type HistoryRow = components["schemas"]["HistoryRow"];

const RECEIPT_STATE: ReceiptLinkState = { knownSent: true };

/** SCREENS.md 4.4.5: date, counterparty, reference, type badge, amount. Shared by Home and Activity. */
export const historyColumns: Column<HistoryRow>[] = [
  { key: "date", header: "Date", cell: (row) => <Timestamp iso={row.created_at} /> },
  {
    key: "counterparty",
    header: "Counterparty",
    cell: (row) => (
      <Link to={`/activity/${row.id}`} state={RECEIPT_STATE} className="text-accent-text underline underline-offset-2">
        {row.direction === "topup" ? "Top-up" : (row.counterparty_name ?? "Unknown account")}
      </Link>
    ),
  },
  { key: "reference", header: "Reference", cell: (row) => row.reference ?? "" },
  { key: "type", header: "Type", cell: (row) => <StatusBadge kind={row.direction} /> },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    cell: (row) => <AmountText amount={row.amount} direction={row.direction === "sent" ? "out" : "in"} />,
  },
];
