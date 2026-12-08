import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse, type HttpHandler } from "msw";
import { describe, expect, test } from "vitest";
import { AppProviders } from "../app/AppProviders";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { createHandlers } from "../mocks/handlers";
import type { Scenario } from "../mocks/scenarios";
import { SESSION_ATTEMPTS_KEY } from "../outcome/sessionAttempts";
import { requestLog, server, testApiClient } from "../test/server";
import { LaneCard, type LaneAccount } from "./LaneCard";
import { LANE_ACCOUNT_STORAGE, LANE_LIMIT, LANE_STORAGE, readLaneAttempts, type LaneAttempt } from "./laneStore";

// Stand-ins for the seed accounts 998, 999 and 1000 until B1's accounts.ts is on this branch.
const ACCOUNTS: LaneAccount[] = [
  { id: FIXTURE_IDS.aisyah, label: "Account A" },
  { id: FIXTURE_IDS.daniel, label: "Account B" },
  { id: FIXTURE_IDS.mei, label: "Account C" },
];
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const T1 = (entry: string) => entry === "POST /api/transfers";

type LaneRender = { scenario?: Scenario; injectedAt?: string | null; overrides?: HttpHandler[] };

/** Overrides go first so they win over the mock API, as in renderApp. */
const renderLane = ({ scenario = "normal", injectedAt = null, overrides = [] }: LaneRender = {}) => {
  server.use(...overrides, ...createHandlers(createMockDb(), { scenario: () => scenario }));
  return render(
    <AppProviders client={testApiClient(150)} intervals={{ runStatusMs: 60_000 }}>
      <LaneCard accounts={ACCOUNTS} injectedAt={injectedAt} />
    </AppProviders>,
  );
};

const sendButton = () => screen.getByRole("button", { name: "Send" });
const attemptsTable = () => screen.getByRole("table", { name: "Your transfer attempts" });

/** Waits for L1's first answer, so the lane is not frozen by "no answer yet" (SCREENS 1.6). */
const ready = async () => waitFor(() => expect(sendButton()).toBeEnabled());

describe("the lane (SCREENS 4.10 item 5)", () => {
  test("one press sends one T1 with a fresh UUIDv4, with no review dialog", async () => {
    const ids: string[] = [];
    renderLane({
      overrides: [
        http.post("*/api/transfers", async ({ request }) => {
        const body = (await request.clone().json()) as { id: string };
        ids.push(body.id);
        return undefined;
      }),
      ],
    });
    await ready();
    fireEvent.click(sendButton());
    await within(attemptsTable()).findByText("Sent");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(sendButton());
    await waitFor(() => expect(within(attemptsTable()).getAllByText("Sent")).toHaveLength(2));
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(UUID_V4);
    expect(ids[1]).toMatch(UUID_V4);
    expect(ids[0]).not.toBe(ids[1]);
  });

  test("one at a time: a second press while the first is in flight sends nothing", async () => {
    renderLane({
      overrides: [
        http.post("*/api/transfers", async () => {
        await new Promise((resolve) => setTimeout(resolve, 80));
        return undefined;
      }),
      ],
    });
    await ready();
    fireEvent.click(sendButton());
    fireEvent.click(sendButton());
    fireEvent.click(sendButton());
    await within(attemptsTable()).findByText("Sent");
    expect(requestLog.filter(T1)).toHaveLength(1);
  });

  test("the default amount is 1.00 and the balance shows with As of", async () => {
    renderLane();
    expect(screen.getByLabelText("Amount")).toHaveValue("1.00");
    expect(await screen.findByText(/As of/)).toBeInTheDocument();
  });

  test("no response is unknown with Check status; T3 404 makes it Not sent", async () => {
    renderLane({
      overrides: [
        http.post("*/api/transfers", () => HttpResponse.error()),
      ],
    });
    await ready();
    fireEvent.click(sendButton());
    const table = attemptsTable();
    await within(table).findByText("Unknown");
    fireEvent.click(within(table).getByRole("button", { name: "Check status" }));
    await within(table).findByText("Not sent");
    expect(requestLog.some((entry) => entry.startsWith("GET /api/transactions/"))).toBe(true);
  });

  test("an unknown attempt that T3 finds becomes Sent", async () => {
    renderLane({
      overrides: [
        http.post("*/api/transfers", () => HttpResponse.error()),
      http.get("*/api/transactions/:id", ({ params }) =>
        HttpResponse.json({
          id: String(params.id),
          kind: "transfer",
          from_account_id: FIXTURE_IDS.aisyah,
          to_account_id: FIXTURE_IDS.daniel,
          from_name: "Aisyah Rahman",
          to_name: "Daniel Tan",
          amount: "1.0000",
          reference: null,
          created_at: "2026-12-08T10:00:00.000Z",
        }),
      ),
      ],
    });
    await ready();
    fireEvent.click(sendButton());
    await within(attemptsTable()).findByText("Unknown");
    fireEvent.click(within(attemptsTable()).getByRole("button", { name: "Check status" }));
    await within(attemptsTable()).findByText("Sent");
  });

  test("a 503 is Failed with the outcome model's message", async () => {
    renderLane({ scenario: "db-unavailable" });
    await ready();
    fireEvent.click(sendButton());
    await within(attemptsTable()).findByText("Failed");
    expect(within(attemptsTable()).getByText(/Transfer failed\. No money moved\./)).toBeInTheDocument();
  });

  test("attempts are kept under vl-demo-lane, newest first, never in /activity's list", async () => {
    renderLane({
      overrides: [
        http.post("*/api/transfers", () => HttpResponse.error()),
      ],
    });
    await ready();
    fireEvent.click(sendButton());
    await within(attemptsTable()).findByText("Unknown");
    expect(readLaneAttempts()).toHaveLength(1);
    expect(window.sessionStorage.getItem(LANE_STORAGE)).not.toBeNull();
    expect(window.sessionStorage.getItem(SESSION_ATTEMPTS_KEY)).toBeNull();
  });

  test("at most 50 rows, the oldest dropped", async () => {
    const old: LaneAttempt[] = Array.from({ length: LANE_LIMIT }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      at: new Date(Date.UTC(2026, 11, 8, 9, 0, LANE_LIMIT - i)).toISOString(),
      fromId: FIXTURE_IDS.aisyah,
      toId: FIXTURE_IDS.daniel,
      toLabel: "Account B",
      amount: "1.00",
      state: "sent",
      message: null,
      elapsedMs: 10,
      debug: null,
    }));
    window.sessionStorage.setItem(LANE_STORAGE, JSON.stringify(old));
    renderLane();
    await ready();
    fireEvent.click(sendButton());
    await waitFor(() => expect(readLaneAttempts()[0]?.id).not.toBe(old[0]?.id));
    const stored = readLaneAttempts();
    expect(stored).toHaveLength(LANE_LIMIT);
    expect(stored.some((row) => row.id === old[LANE_LIMIT - 1]?.id)).toBe(false);
  });

  test("disabled during the read freeze, with the evaluation line", async () => {
    renderLane({ scenario: "run-active" });
    await screen.findByText("An evaluation run is in progress.");
    expect(sendButton()).toBeDisabled();
  });

  test("the account choice is saved, and Send to offers the other two", async () => {
    renderLane();
    const from = screen.getByLabelText("Your account");
    fireEvent.change(from, { target: { value: FIXTURE_IDS.daniel } });
    expect(window.sessionStorage.getItem(LANE_ACCOUNT_STORAGE)).toBe(FIXTURE_IDS.daniel);
    const to = screen.getByLabelText("Send to");
    expect(within(to).getAllByRole("option").map((option) => option.textContent)).toEqual(["Account A", "Account C"]);
  });

  test("seconds from injection show when the injection is known", async () => {
    renderLane({ injectedAt: new Date(Date.now() - 12_000).toISOString() });
    await ready();
    fireEvent.click(sendButton());
    const row = await within(attemptsTable()).findByText("Sent");
    expect(row.closest("tr")?.textContent).toMatch(/\+1[23]\.\d s/);
  });

  test("an amount the outcome model refuses is a field error and sends nothing", async () => {
    renderLane();
    await ready();
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "0" } });
    fireEvent.click(sendButton());
    expect(await screen.findByText("Enter an amount above RM 0.00.")).toBeInTheDocument();
    expect(requestLog.filter(T1)).toEqual([]);
  });
});
