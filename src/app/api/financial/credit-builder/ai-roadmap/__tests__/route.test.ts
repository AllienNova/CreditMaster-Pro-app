/**
 * Tests for /api/financial/credit-builder/ai-roadmap
 *
 * This route used to answer with a hardcoded object and no data access at all,
 * and the previous version of this file asserted that fabrication directly —
 * a non-empty `milestones` array for a user with nothing on file, and a
 * milestone shape that only existed because the object was a literal. They are
 * replaced by assertions that hold only if the response came from the caller's
 * own rows, including one that fails if any creditor name leaks back in.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

const mockActions = jest.fn();
const mockScoresEq = jest.fn();
const mockScores = jest.fn();
const mockAccounts = jest.fn();
const mockTables: string[] = [];
jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => ({
    from: (table: string) => {
      mockTables.push(table);
      if (table === "credit_score_history") {
        return {
          select: () => ({
            eq: (...args: unknown[]) => {
              mockScoresEq(...args);
              return { order: mockScores };
            },
          }),
        };
      }
      const eq = table === "credit_builder_actions" ? mockActions : mockAccounts;
      return { select: () => ({ eq }) };
    },
  }),
}));

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = { id: "user-123", email: "test@example.com", role: "premium" };

function actionRow(over: Record<string, unknown> = {}) {
  return {
    id: "act-1",
    action_type: "payment",
    category: "payment_history",
    title: "Set up autopay on every card",
    points_impact: 18,
    completed: false,
    completed_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

const maxedCardRow = {
  id: "acct-card",
  account_type: "credit_card",
  creditor_name: "Everyday Bank",
  account_number: "****5555",
  balance: 4000,
  credit_limit: 5000,
  payment_status: "current",
  opened_date: "2020-09-09",
  payment_history: ["C", "C", "C"],
  credit_reports: { bureau: "equifax" },
};

function request() {
  const url = "http://localhost:3000/api/financial/credit-builder/ai-roadmap";
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("GET /api/financial/credit-builder/ai-roadmap", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTables.length = 0;
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    mockActions.mockResolvedValue({ data: [], error: null });
    mockScores.mockResolvedValue({ data: [], error: null });
    mockAccounts.mockResolvedValue({ data: [], error: null });
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated request", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      expect((await GET(request())).status).toBe(401);
    });

    it("should return 403 for user without permission", async () => {
      (rbac.hasPermission as jest.Mock).mockReturnValue(false);
      expect((await GET(request())).status).toBe(403);
    });
  });

  it("scopes every read to the caller", async () => {
    await GET(request());

    expect(mockActions).toHaveBeenCalledWith("user_id", mockUser.id);
    expect(mockScoresEq).toHaveBeenCalledWith("user_id", mockUser.id);
    expect(mockAccounts).toHaveBeenCalledWith("user_id", mockUser.id);
  });

  // Q4: one row per bureau per report, so progress can be measured per bureau.
  it("reads scores from credit_score_history, with their bureau", async () => {
    await GET(request());

    expect(mockTables).toContain("credit_score_history");
    expect(mockTables).not.toContain("credit_scores");
  });

  it("returns an empty roadmap — not an invented one — with nothing on file", async () => {
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.milestones).toEqual([]);
    expect(body.data.prioritizedActions).toEqual([]);
    expect(body.data.roadmapScore).toBe(0);
    expect(body._meta.scoreOnFile).toBe(false);
  });

  it("returns an empty roadmap when there are actions but no score", async () => {
    // Every milestone is "reach N points"; with no baseline, N is invented.
    mockActions.mockResolvedValue({ data: [actionRow()], error: null });

    const body = await (await GET(request())).json();

    expect(body.data.milestones).toEqual([]);
    expect(body._meta.scoreOnFile).toBe(false);
    expect(body._meta.actionsRead).toBe(1);
  });

  it("derives the roadmap from the caller's own rows", async () => {
    mockActions.mockResolvedValue({
      data: [actionRow(), actionRow({ id: "act-2", completed: true })],
      error: null,
    });
    mockScores.mockResolvedValue({
      data: [
        { bureau: "experian", score: 640, recorded_at: "2026-01-01T00:00:00Z" },
        { bureau: "equifax", score: 600, recorded_at: "2026-02-01T00:00:00Z" },
        { bureau: "experian", score: 668, recorded_at: "2026-04-01T00:00:00Z" },
        { bureau: "equifax", score: 610, recorded_at: "2026-04-02T00:00:00Z" },
      ],
      error: null,
    });
    mockAccounts.mockResolvedValue({ data: [maxedCardRow], error: null });

    const body = await (await GET(request())).json();

    // Experian 640 -> 668 and Equifax 600 -> 610, each against itself.
    expect(body.data.progressMetrics.startingScore).toBe(620);
    expect(body.data.progressMetrics.currentScore).toBe(639);
    expect(body.data.progressMetrics.pointsGained).toBe(19);
    expect(body.data.milestones.length).toBeGreaterThan(0);
    expect(body._meta.scoreOnFile).toBe(true);
    expect(body._meta.actionsRead).toBe(2);
  });

  it("names no creditor the caller does not have", async () => {
    mockActions.mockResolvedValue({ data: [actionRow()], error: null });
    mockScores.mockResolvedValue({
      data: [{ bureau: "experian", score: 650, recorded_at: "2026-01-01T00:00:00Z" }],
      error: null,
    });
    mockAccounts.mockResolvedValue({ data: [maxedCardRow], error: null });

    const serialised = JSON.stringify(await (await GET(request())).json());

    expect(serialised).not.toMatch(/Chase|Discover|Capital One/);
  });

  it("drops an account whose report carries no recognisable bureau", async () => {
    mockScores.mockResolvedValue({
      data: [{ bureau: "experian", score: 650, recorded_at: "2026-01-01T00:00:00Z" }],
      error: null,
    });
    mockAccounts.mockResolvedValue({
      data: [{ ...maxedCardRow, credit_reports: { bureau: null } }],
      error: null,
    });

    const body = await (await GET(request())).json();

    expect(body._meta.accountsRead).toBe(0);
  });

  it("leaves out a reading with no time or bureau, which cannot be placed", async () => {
    mockActions.mockResolvedValue({ data: [actionRow()], error: null });
    mockScores.mockResolvedValue({
      data: [
        { bureau: "experian", score: 650, recorded_at: null },
        { bureau: null, score: 640, recorded_at: "2026-01-01T00:00:00Z" },
      ],
      error: null,
    });

    const body = await (await GET(request())).json();

    expect(body._meta.scoreOnFile).toBe(false);
    expect(body.data.milestones).toEqual([]);
  });

  it("fails loudly when the actions query fails", async () => {
    mockActions.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    expect((await GET(request())).status).toBe(500);
  });

  it("fails loudly when the scores query fails", async () => {
    // An empty roadmap here would read as "nothing to do".
    mockScores.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    expect((await GET(request())).status).toBe(500);
  });

  it("fails loudly when the accounts query fails", async () => {
    mockAccounts.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    expect((await GET(request())).status).toBe(500);
  });
});
