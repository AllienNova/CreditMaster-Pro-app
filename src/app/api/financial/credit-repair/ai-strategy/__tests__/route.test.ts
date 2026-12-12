/**
 * Tests for /api/financial/credit-repair/ai-strategy
 *
 * This route used to answer with a hardcoded object and no data access at all,
 * and the previous version of this file asserted that fabrication directly:
 * `repairScore` had to equal 88, and `prioritizedActions[0]` had to exist for
 * a user with no accounts. Both held only because the numbers were constants.
 * They are replaced by assertions that hold only if the response is derived
 * from the caller's own rows.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

const mockAccounts = jest.fn();
const mockScore = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) =>
      table === "credit_scores"
        ? {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({ maybeSingle: mockScore }),
                }),
              }),
            }),
          }
        : { select: () => ({ eq: mockAccounts }) },
  }),
}));

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = { id: "user-123", email: "test@example.com", role: "premium" };

/** Shape matches the `credit_accounts` columns the route selects. */
const collectionRow = {
  id: "acct-collection",
  account_type: "collection",
  creditor_name: "Midland Credit",
  account_number: null,
  balance: 450,
  credit_limit: null,
  payment_status: "collection",
  opened_date: "2021-06-02",
  payment_history: [],
  credit_reports: { bureau: "experian" },
};

/** Revolving and heavily utilised: 4,000 of 5,000. */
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

function createMockRequest() {
  const url = "http://localhost:3000/api/financial/credit-repair/ai-strategy";
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("GET /api/financial/credit-repair/ai-strategy", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    mockAccounts.mockResolvedValue({ data: [], error: null });
    mockScore.mockResolvedValue({ data: null, error: null });
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated request", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      expect((await GET(createMockRequest())).status).toBe(401);
    });

    it("should return 403 for user without permission", async () => {
      (rbac.hasPermission as jest.Mock).mockReturnValue(false);
      expect((await GET(createMockRequest())).status).toBe(403);
    });
  });

  it("scopes the account query to the caller", async () => {
    await GET(createMockRequest());

    expect(mockAccounts).toHaveBeenCalledWith("user_id", mockUser.id);
  });

  it("returns an empty strategy — not an invented one — with no accounts", async () => {
    const response = await GET(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.prioritizedActions).toEqual([]);
    expect(body.data.quickWins).toEqual([]);
    // The repair score was a weighted sum of invented rates; it is gone.
    expect(body.data).not.toHaveProperty("repairScore");
    expect(body._meta.accountsRead).toBe(0);
  });

  it("derives actions from the caller's own accounts", async () => {
    mockAccounts.mockResolvedValue({
      data: [collectionRow, maxedCardRow],
      error: null,
    });
    mockScore.mockResolvedValue({ data: { score: 640 }, error: null });

    const body = await (await GET(createMockRequest())).json();

    expect(body.data.prioritizedActions.length).toBeGreaterThan(0);
    expect(body._meta.accountsRead).toBe(2);
    expect(body._meta.scoreOnFile).toBe(true);

    // Nothing in the response may name a creditor the caller does not have.
    const serialised = JSON.stringify(body);
    expect(serialised).not.toMatch(/Capital One|Chase|Discover/);
  });

  it("omits predictions rather than anchoring them to an invented baseline", async () => {
    mockAccounts.mockResolvedValue({ data: [maxedCardRow], error: null });
    mockScore.mockResolvedValue({ data: null, error: null });

    const body = await (await GET(createMockRequest())).json();

    // The old route claimed a 620 baseline climbing to 720 for everyone.
    expect(body.data.impactPredictions).toEqual([]);
    expect(body.data.timelineEstimates).toEqual([]);
    expect(body._meta.scoreOnFile).toBe(false);
  });

  it("fails loudly when the account query fails", async () => {
    // An empty strategy here would render as a confident "nothing to repair".
    mockAccounts.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    const response = await GET(createMockRequest());

    expect(response.status).toBe(500);
    expect((await response.json()).success).toBe(false);
  });

  it("fails loudly when the score query fails", async () => {
    mockAccounts.mockResolvedValue({ data: [maxedCardRow], error: null });
    mockScore.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    expect((await GET(createMockRequest())).status).toBe(500);
  });

  it("drops an account whose report carries no recognisable bureau", async () => {
    mockAccounts.mockResolvedValue({
      data: [{ ...maxedCardRow, credit_reports: { bureau: null } }],
      error: null,
    });

    const body = await (await GET(createMockRequest())).json();

    expect(body._meta.accountsRead).toBe(0);
    expect(body.data.prioritizedActions).toEqual([]);
  });

  it("should return 503 when the role cannot be resolved", async () => {
    mockResolveRoleFromDb.mockRejectedValue(new Error("Role resolution failed"));

    expect((await GET(createMockRequest())).status).toBe(503);
  });
});
