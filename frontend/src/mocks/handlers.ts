import { delay, http, HttpResponse, type HttpHandler, type JsonBodyType } from "msw";
import type { components } from "../api/schema";
import type { DbResult, ErrorCode, MockDb } from "./db";
import type { Scenario } from "./scenarios";

type Schemas = components["schemas"];

/** Endpoint IDs from SCREENS.md 1.1. The scenario layer (Task 2) keys on them. */
export type RouteId = "A1" | "A2" | "T1" | "T2" | "T3" | "Q1" | "Q2" | "Q3" | "Q4" | "Q5" | "Q6" | "Q7" | "N2" | "N3" | "L1" | "S1";
type Resolver = Parameters<typeof http.all>[1];
type Params = Record<string, string | readonly string[] | undefined>;

const SERVICES: readonly Schemas["ServiceName"][] = ["account", "transaction", "query", "notification"];
/** The slow scenario's delay: 4s, under the 5s UI timeout (SCREENS.md 2.3). */
export const SLOW_MS = 4000;
/** db-unavailable hits the writes and the two reads that go to the primary (CC-042, CC-055). */
const PRIMARY_ROUTES: ReadonlySet<RouteId> = new Set<RouteId>(["A1", "A2", "T1", "T2", "T3", "N3"]);
const RUN_MS = 10 * 60_000;

export type HandlerOptions = { scenario?: () => Scenario; slowMs?: number };
let requestCounter = 0;

export const errorBody = (code: ErrorCode, message: string): Schemas["ErrorEnvelope"] => {
  requestCounter += 1;
  return { error: { code, message, retryable: code === "DB_UNAVAILABLE" || code === "UPSTREAM_UNAVAILABLE", request_id: `mock-${requestCounter}` } };
};

const errorResponse = (status: number, code: ErrorCode, message: string) => HttpResponse.json(errorBody(code, message), { status });
const reply = <T extends JsonBodyType>(result: DbResult<T>) =>
  result.ok ? HttpResponse.json(result.body, { status: result.status }) : errorResponse(result.status, result.code, result.message);
const param = (params: Params, name: string): string => {
  const value = params[name];
  return typeof value === "string" ? value : "";
};
const searchParam = (request: Request, name: string): string | null => new URL(request.url).searchParams.get(name);

/** limit query parameter: absent uses the default; outside 1..max is a 422 (null here). */
const limitParam = (request: Request, fallback: number, max: number): number | null => {
  const raw = searchParam(request, "limit");
  if (raw === null) return fallback;
  const value = parseInt(raw, 10);
  return String(value) === raw && value >= 1 && value <= max ? value : null;
};

/** A body that is not JSON becomes undefined, which the database rejects as VALIDATION_ERROR. */
const readJson = async (request: Request): Promise<unknown> => {
  try {
    return await request.json();
  } catch (error) {
    console.warn("[mock] request body is not JSON", error);
    return undefined;
  }
};

export const createHandlers = (db: MockDb, { scenario = () => "normal", slowMs = SLOW_MS }: HandlerOptions = {}): HttpHandler[] => {
  /** Scenario layer (CC-042). Runs before every resolver; L1 is exempt from the failure scenarios. */
  const route =
    (id: RouteId, resolver: Resolver): Resolver =>
    async (info) => {
      const current = scenario();
      db.setReplicaPaused(current === "replica-lag");
      if (id !== "L1") {
        if (current === "slow") await delay(slowMs);
        if (current === "timeout") await delay("infinite");
        if (current === "network-error") return HttpResponse.error();
        if (current === "db-unavailable" && PRIMARY_ROUTES.has(id)) return errorResponse(503, "DB_UNAVAILABLE", "The database is unavailable.");
        if (current === "upstream-unavailable" && id === "T1") return errorResponse(503, "UPSTREAM_UNAVAILABLE", "The account check could not run.");
      }
      return resolver(info);
    };
  const badLimit = () => errorResponse(422, "VALIDATION_ERROR", "limit is out of range.");

  return [
    http.post("*/api/accounts", route("A1", async ({ request }) => reply(db.createAccount(await readJson(request))))),
    http.get(
      "*/api/accounts/:accountId",
      route("A2", ({ params }) => {
        const account = db.getAccount(param(params, "accountId"), "primary");
        return account ? HttpResponse.json(account) : errorResponse(404, "ACCOUNT_NOT_FOUND", "Account not found.");
      }),
    ),
    http.post("*/api/transfers", route("T1", async ({ request }) => reply(db.transfer(await readJson(request))))),
    http.post("*/api/topups", route("T2", async ({ request }) => reply(db.topup(await readJson(request))))),
    http.get(
      "*/api/transactions/:transactionId",
      route("T3", ({ params }) => {
        const transaction = db.getTransaction(param(params, "transactionId"), "primary");
        return transaction ? HttpResponse.json(transaction) : errorResponse(404, "TRANSACTION_NOT_FOUND", "Transaction not found.");
      }),
    ),
    http.get(
      "*/api/query/accounts",
      route("Q1", ({ request }) => {
        const limit = limitParam(request, 50, 50);
        return limit === null ? badLimit() : reply(db.listAccounts(limit, searchParam(request, "cursor"), searchParam(request, "q")));
      }),
    ),
    http.get(
      "*/api/query/accounts/:accountId",
      route("Q2", ({ params }) => {
        const account = db.getAccount(param(params, "accountId"), "replica");
        return account ? HttpResponse.json(account) : errorResponse(404, "ACCOUNT_NOT_FOUND", "Account not found.");
      }),
    ),
    http.get(
      "*/api/query/accounts/:accountId/transactions",
      route("Q3", ({ request, params }) => {
        const direction = searchParam(request, "direction");
        if (direction !== null && direction !== "in" && direction !== "out") return errorResponse(422, "VALIDATION_ERROR", "direction must be in or out.");
        const limit = limitParam(request, 20, 100);
        return limit === null ? badLimit() : reply(db.history(param(params, "accountId"), direction, limit, searchParam(request, "cursor")));
      }),
    ),
    http.get(
      "*/api/query/transactions/:transactionId",
      route("Q4", ({ params }) => {
        const transaction = db.getTransaction(param(params, "transactionId"), "replica");
        return transaction ? HttpResponse.json(transaction) : errorResponse(404, "TRANSACTION_NOT_FOUND", "Transaction not found.");
      }),
    ),
    http.get(
      "*/api/query/accounts/:accountId/summary",
      route("Q5", ({ request, params }) => reply(db.summary(param(params, "accountId"), searchParam(request, "month") ?? ""))),
    ),
    http.get(
      "*/api/query/accounts/:accountId/export.csv",
      route("Q6", ({ request, params }) => {
        const result = db.exportCsv(param(params, "accountId"), searchParam(request, "from") ?? "", searchParam(request, "to") ?? "");
        return result.ok
          ? new HttpResponse(result.body, { headers: { "content-type": "text/csv" } })
          : errorResponse(result.status, result.code, result.message);
      }),
    ),
    http.get(
      "*/api/query/accounts/:accountId/recipients",
      route("Q7", ({ request, params }) => {
        const limit = limitParam(request, 5, 20);
        return limit === null ? badLimit() : reply(db.recipients(param(params, "accountId"), limit));
      }),
    ),
    http.get(
      "*/api/notifications",
      route("N2", ({ request }) => {
        const limit = limitParam(request, 20, 100);
        return limit === null ? badLimit() : reply(db.notifications(searchParam(request, "account_id") ?? "", limit, searchParam(request, "cursor")));
      }),
    ),
    http.post(
      "*/api/notifications/read",
      route("N3", async ({ request }) => {
        const body = await readJson(request);
        if (typeof body !== "object" || body === null || !("account_id" in body) || !("up_to_id" in body)) {
          return errorResponse(422, "VALIDATION_ERROR", "account_id and up_to_id are required.");
        }
        return reply(db.markRead(String(body.account_id), String(body.up_to_id)));
      }),
    ),
    http.get(
      "*/api/loadgen/status",
      route("L1", () => {
        const now = Date.now();
        const current = scenario();
        const running = current === "run-active" || current === "demo-active";
        return HttpResponse.json<Schemas["LoadgenStatus"]>({
          state: running ? "running" : "idle",
          run_id: running ? "run-mock-001" : null,
          ends_at: running ? new Date(now + RUN_MS).toISOString() : null,
          checked_at: new Date(now).toISOString(),
          // run-active sends no mode, like an older Load Generator, so it still freezes (D368).
          ...(current === "demo-active" ? { mode: "demo" as const } : {}),
        });
      }),
    ),
    http.get(
      "*/api/status/:service",
      route("S1", ({ params }) => {
        const service = SERVICES.find((name) => name === param(params, "service"));
        if (!service) return errorResponse(422, "VALIDATION_ERROR", "Unknown service.");
        return HttpResponse.json<Schemas["ServiceStatus"]>({
          service,
          db_reachable: true,
          db_role: service === "query" ? "replica" : "primary",
          latency_ms: 4 + SERVICES.indexOf(service),
          checked_at: new Date().toISOString(),
        });
      }),
    ),
  ];
};
