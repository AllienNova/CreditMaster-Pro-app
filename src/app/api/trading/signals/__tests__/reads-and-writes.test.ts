/** @jest-environment node */

const mockValidate = jest.fn();
const mockResolveRole = jest.fn();
const mockFrom = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: { validateFromHeaders: (...a: unknown[]) => mockValidate(...a) },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...a: unknown[]) => mockResolveRole(...a),
}));
jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(),
  supabaseAdmin: { from: (...a: unknown[]) => mockFrom(...a) },
}));

import { NextRequest } from "next/server";
import { GET, POST } from "../route";

const URL_BASE = "http://localhost:3000/api/trading/signals";

/** A query builder that answers every chain with the next queued result. */
function answers(...results: unknown[]) {
  let index = 0;
  const next = () => Promise.resolve(results[Math.min(index++, results.length - 1)]);
  const chain: Record<string, unknown> = {};
  for (const method of [
    "select", "eq", "gte", "lt", "not", "order", "limit", "update", "insert",
  ]) {
    chain[method] = jest.fn(() => chain);
  }
  chain.single = jest.fn(next);
  chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
    next().then(resolve, reject);
  mockFrom.mockReturnValue(chain);
  return chain;
}

const post = (body: unknown) =>
  POST({
    url: URL_BASE,
    method: "POST",
    headers: new Headers(),
    nextUrl: new URL(URL_BASE),
    json: async () => body,
  } as unknown as NextRequest);
const FAILED = { data: null, count: null, error: new Error("db down") };
const ROW = {
  id: "SIG-1",
  symbol: "AAPL",
  created_at: "2026-01-02T00:00:00Z",
  confidence: "0.4",
  source: "pctt",
  action: "long",
  status: "active",
};

beforeEach(() => {
  mockValidate.mockResolvedValue({
    valid: true,
    user: { id: "user-1", email: "user@example.com" },
  });
  mockResolveRole.mockResolvedValue("user");
});

describe("GET /api/trading/signals", () => {
  it.each(["", "?action=active", "?action=summary"])(
    "answers 500, not an empty list, when the read fails (%s)",
    async (query) => {
      answers(FAILED);
      const res = await GET(new NextRequest(`${URL_BASE}${query}`));
      expect(res.status).toBe(500);
      expect((await res.json()).data).toBeUndefined();
    },
  );

  it("reports the stored confidence", async () => {
    answers({ data: [ROW], error: null });
    const res = await GET(new NextRequest(`${URL_BASE}?action=active`));
    const { data } = await res.json();
    expect(data.count).toBe(1);
    expect(data.signals[0].confidence).toBe(0.4);
  });

  it("summarizes the stored signals", async () => {
    answers({ data: [ROW], error: null });
    const res = await GET(new NextRequest(`${URL_BASE}?action=summary`));
    expect((await res.json()).data).toMatchObject({
      total: 1,
      active: 1,
      avgConfidence: 0.4,
    });
  });
});

describe("POST /api/trading/signals", () => {
  it.each([undefined, 0, 1.2, "high"])(
    "refuses to invent a confidence (%s)",
    async (confidence) => {
      const chain = answers({ data: ROW, error: null });
      const res = await post({
        action: "create",
        symbol: "AAPL",
        side: "long",
        confidence,
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/confidence/);
      expect(chain.insert).not.toHaveBeenCalled();
    },
  );

  it("stores the confidence it was given", async () => {
    const chain = answers({ data: ROW, error: null });
    const res = await post({
      action: "create",
      symbol: "AAPL",
      side: "long",
      confidence: 0.4,
    });
    expect(res.status).toBe(200);
    expect(chain.insert).toHaveBeenCalledWith(
      expect.objectContaining({ confidence: 0.4, user_id: "user-1" }),
    );
  });

  it.each(["cancel", "trigger"])(
    "does not report success when the %s write fails",
    async (action) => {
      answers({ data: { id: "SIG-1" }, error: null }, FAILED);
      const res = await post({ action, signalId: "SIG-1" });
      expect(res.status).toBe(500);
    },
  );

  it.each(["cancel", "trigger"])("returns the %s result", async (action) => {
    answers({ data: { id: "SIG-1" }, error: null }, { data: ROW, error: null });
    const res = await post({ action, signalId: "SIG-1" });
    expect(res.status).toBe(200);
    expect((await res.json()).data.symbol).toBe("AAPL");
  });

  it("does not report a failed cleanup as nothing to clean", async () => {
    answers(FAILED);
    expect((await post({ action: "cleanup" })).status).toBe(500);
  });
});
