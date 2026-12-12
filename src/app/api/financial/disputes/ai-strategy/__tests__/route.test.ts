/**
 * Tests for /api/financial/disputes/ai-strategy
 *
 * This route used to answer with a hardcoded object and no data access at all,
 * and the previous version of this file asserted that fabrication directly —
 * `overallSuccessScore` had to equal 76, and `dataSourcesUsed` had to contain
 * "dispute-service", a service the route never called. Those assertions are
 * gone, replaced by ones that hold only if the response is derived from the
 * caller's own rows.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

const mockEq = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: mockEq }) }),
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

const currentRow = {
  id: "acct-current",
  account_type: "credit_card",
  creditor_name: "Healthy Bank",
  account_number: "****5555",
  balance: 300,
  credit_limit: 5000,
  payment_status: "current",
  opened_date: "2020-09-09",
  payment_history: ["C", "C", "C"],
  credit_reports: { bureau: "equifax" },
};

function createMockRequest() {
  const url = "http://localhost:3000/api/financial/disputes/ai-strategy";
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("GET /api/financial/disputes/ai-strategy", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    mockEq.mockResolvedValue({ data: [collectionRow, currentRow], error: null });
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated request", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      const response = await GET(createMockRequest());
      expect(response.status).toBe(401);
    });

    it("should return 403 for a user without the permission", async () => {
      (rbac.hasPermission as jest.Mock).mockReturnValue(false);
      const response = await GET(createMockRequest());
      expect(response.status).toBe(403);
    });
  });

  it("derives opportunities from the caller's own accounts", async () => {
    const response = await GET(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);

    // Only the adverse account is disputable; the account in good standing is
    // not, and inventing an opportunity against it would be the old bug in a
    // new form.
    expect(body.data.opportunities).toHaveLength(1);
    const [opportunity] = body.data.opportunities;
    expect(opportunity.itemDescription).toContain("Midland Credit");
    expect(opportunity.bureau).toBe("experian");
    // No outcome data exists for a bureau's decision, so no probability is
    // attached to the opportunity (G-010).
    expect(opportunity).not.toHaveProperty("successProbability");
    expect(opportunity).not.toHaveProperty("estimatedImpact");
  });

  it("never names a creditor the caller does not have", async () => {
    const response = await GET(createMockRequest());
    const body = await response.json();
    const serialized = JSON.stringify(body.data.opportunities);
    // The figures the hardcoded version shipped to every user.
    expect(serialized).not.toContain("Capital One");
    expect(serialized).not.toContain("ABC Auto Loans");
  });

  it("reports what it actually looked at", async () => {
    const response = await GET(createMockRequest());
    const body = await response.json();
    expect(body._meta.accountsAnalyzed).toBe(2);
    expect(body._meta.negativeItems).toBe(1);
    expect(body._meta.dataSourcesUsed).toContain("credit_accounts");
    expect(body._meta.dataSourcesUsed).not.toContain("dispute-service");
  });

  it("returns an honest empty result when there are no accounts", async () => {
    mockEq.mockResolvedValue({ data: [], error: null });
    const response = await GET(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.opportunities).toEqual([]);
    expect(body.data).not.toHaveProperty("overallSuccessScore");
    expect(body.data.recommendedNextSteps[0]).toMatch(/link a credit report/i);
    expect(body.degraded).toBeUndefined();
  });

  it("marks a query failure as degraded rather than as an empty result", async () => {
    mockEq.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });
    const response = await GET(createMockRequest());
    const body = await response.json();

    // An outage and "you have nothing to dispute" must not look the same.
    expect(body.degraded).toBe(true);
    expect(body._meta.fallback).toBe(true);
    expect(body.data.opportunities).toEqual([]);
  });

  it("drops an account whose report has no usable bureau", async () => {
    mockEq.mockResolvedValue({
      data: [{ ...collectionRow, credit_reports: { bureau: null } }],
      error: null,
    });
    const response = await GET(createMockRequest());
    const body = await response.json();
    // Defaulting the bureau to "all" would be another invented value.
    expect(body.data.opportunities).toEqual([]);
    expect(body._meta.accountsAnalyzed).toBe(0);
  });

  it("fails closed when role resolution fails", async () => {
    mockResolveRoleFromDb.mockRejectedValue(new Error("Role resolution failed"));
    const response = await GET(createMockRequest());
    expect(response.status).toBe(503);
  });
});
