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
const mockScores = jest.fn();
const mockAccounts = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => {
      if (table === "credit_scores") {
        return {
          select: () => ({ eq: () => ({ order: mockScores }) }),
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
    expect(mockAccounts).toHaveBeenCalledWith("user_id", mockUser.id);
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
        { score: 640, score_date: "2026-01-01" },
        { score: 668, score_date: "2026-04-01" },
      ],
      error: null,
    });
    mockAccounts.mockResolvedValue({ data: [maxedCardRow], error: null });

    const body = await (await GET(request())).json();

    expect(body.data.progressMetrics.startingScore).toBe(640);
    expect(body.data.progressMetrics.currentScore).toBe(668);
    expect(body.data.milestones.length).toBeGreaterThan(0);
    expect(body._meta.scoreOnFile).toBe(true);
    expect(body._meta.actionsRead).toBe(2);
  });

  it("names no creditor the caller does not have", async () => {
    mockActions.mockResolvedValue({ data: [actionRow()], error: null });
    mockScores.mockResolvedValue({
      data: [{ score: 650, score_date: "2026-01-01" }],
      error: null,
    });
    mockAccounts.mockResolvedValue({ data: [maxedCardRow], error: null });

    const serialised = JSON.stringify(await (await GET(request())).json());

    expect(serialised).not.toMatch(/Chase|Discover|Capital One/);
  });

  it("drops an account whose report carries no recognisable bureau", async () => {
    mockScores.mockResolvedValue({
      data: [{ score: 650, score_date: "2026-01-01" }],
      error: null,
    });
    mockAccounts.mockResolvedValue({
      data: [{ ...maxedCardRow, credit_reports: { bureau: null } }],
      error: null,
    });

    const body = await (await GET(request())).json();

    expect(body._meta.accountsRead).toBe(0);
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
