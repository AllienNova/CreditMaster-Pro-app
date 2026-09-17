/**
 * Tests for /api/financial/bills/optimizations
 *
 * This route read nothing and returned a fixed object to every user. It told
 * them to phone their ISP quoting "competitor pricing from Spectrum
 * ($59.99/mo)", asserted "you've been a customer for 2+ years", put an 85%
 * success probability on the call, and advised cancelling a streaming service
 * on a usage score no telemetry produces. The previous version of this file
 * asserted the presence of `estimatedSavings`, `tips` and the
 * keep/cancel/downgrade recommendations — so the suite was pinning the
 * fabrication in place.
 *
 * It now reads `recurring_bills` and `bill_negotiation_outcomes`. The tests
 * below assert the arithmetic on those rows, and assert that the invented
 * fields are absent rather than zeroed.
 */

import { NextRequest } from "next/server";

jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: jest.fn().mockResolvedValue("user"),
}));
jest.mock("@/lib/auth/rbac");

/**
 * Mocked per table. Without this the happy path never runs and every
 * assertion below would be measuring the degraded fallback instead.
 */
const mockBills = jest.fn();
const mockOutcomes = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: table === "recurring_bills" ? mockBills : mockOutcomes,
      }),
    }),
  }),
}));

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = { id: "user-123", email: "test@example.com", role: "premium" };

const billRow = {
  id: "bill-1",
  name: "Internet Service",
  category: "utilities",
  amount: 89.99,
  frequency: "monthly",
  due_day: 5,
  last_paid_amount: 89.99,
  average_amount: 89.99,
  is_variable: false,
  provider: "Example ISP",
  status: "active",
};

function createMockRequest(
  url: string,
  options?: { method?: string; body?: unknown },
) {
  const parsedUrl = new URL(url);
  return {
    url,
    method: options?.method || "GET",
    json: jest.fn().mockResolvedValue(options?.body || {}),
    headers: new Headers(),
    nextUrl: parsedUrl,
  } as unknown as NextRequest;
}

const get = async () => {
  const response = await GET(
    createMockRequest("http://localhost:3000/api/financial/bills/optimizations"),
  );
  return { response, body: await response.json() };
};

describe("GET /api/financial/bills/optimizations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    mockBills.mockResolvedValue({ data: [billRow], error: null });
    mockOutcomes.mockResolvedValue({ data: [], error: null });
  });

  it("reads the caller's own bills", async () => {
    const { response, body } = await get();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mockBills).toHaveBeenCalledWith("user_id", mockUser.id);
    expect(mockOutcomes).toHaveBeenCalledWith("user_id", mockUser.id);
    expect(body._meta.dataSourcesUsed).toEqual([
      "recurring_bills",
      "bill_negotiation_outcomes",
    ]);
  });

  it("totals the bills at their monthly cost", async () => {
    mockBills.mockResolvedValue({
      data: [
        { ...billRow, id: "a", amount: 90, frequency: "monthly" },
        { ...billRow, id: "b", amount: 1200, frequency: "annually" },
      ],
      error: null,
    });

    const { body } = await get();

    expect(body.data.monthlyTotal).toBe(190);
    expect(body._meta.billsAnalyzed).toBe(2);
  });

  it("reads a numeric column arriving as a string", async () => {
    // DECIMAL comes back as a string from some drivers; treating "89.99" as
    // unusable would drop the bill out of the total.
    mockBills.mockResolvedValue({
      data: [{ ...billRow, amount: "89.99", average_amount: "80.00", last_paid_amount: "95.00" }],
      error: null,
    });

    const { body } = await get();

    expect(body.data.monthlyTotal).toBe(89.99);
    expect(body.data.amountIncreases).toHaveLength(1);
  });

  it("reports a bill charged above its own average", async () => {
    mockBills.mockResolvedValue({
      data: [{ ...billRow, average_amount: 100, last_paid_amount: 130 }],
      error: null,
    });

    const { body } = await get();

    expect(body.data.amountIncreases[0]).toMatchObject({
      name: "Internet Service",
      averageAmount: 100,
      lastPaidAmount: 130,
      increase: 30,
      increasePercent: 30,
    });
  });

  it("reports the days the caller's own bills land together", async () => {
    mockBills.mockResolvedValue({
      data: [
        { ...billRow, id: "a", name: "Internet", due_day: 1, amount: 90 },
        { ...billRow, id: "b", name: "Rent", due_day: 1, amount: 1400 },
        { ...billRow, id: "c", name: "Phone", due_day: 18, amount: 75 },
      ],
      error: null,
    });

    const { body } = await get();

    // No "recommended due date": nothing here knows when the caller is paid.
    expect(body.data.dueDateClusters).toHaveLength(1);
    expect(body.data.dueDateClusters[0]).toMatchObject({
      dayOfMonth: 1,
      billCount: 2,
      monthlyAmount: 1490,
    });
  });

  it("returns the caller's real negotiation record", async () => {
    mockOutcomes.mockResolvedValue({
      data: [
        { success: true, savings_achieved: 20, previous_monthly_rate: null, new_monthly_rate: null },
        { success: false, savings_achieved: null, previous_monthly_rate: null, new_monthly_rate: null },
      ],
      error: null,
    });

    const { body } = await get();

    expect(body.data.negotiation).toEqual({
      attempts: 2,
      successes: 1,
      successRate: 50,
      totalMonthlySaved: 20,
    });
    expect(body._meta.negotiationsRecorded).toBe(2);
  });

  it("returns a null negotiation record rather than a 0% success rate", async () => {
    // 0% would read as "you tried and failed every time".
    const { body } = await get();
    expect(body.data.negotiation).toBeNull();
  });

  it("excludes a bill whose frequency cannot be read, and counts it", async () => {
    mockBills.mockResolvedValue({
      data: [
        { ...billRow, id: "a", amount: 90, frequency: "monthly" },
        { ...billRow, id: "b", amount: 500, frequency: "every other tuesday" },
      ],
      error: null,
    });

    const { body } = await get();

    expect(body.data.monthlyTotal).toBe(90);
    expect(body._meta.unreadableFrequencyCount).toBe(1);
  });

  it("names an untitled bill rather than rendering a blank row", async () => {
    mockBills.mockResolvedValue({
      data: [{ ...billRow, name: null, category: null, provider: null }],
      error: null,
    });

    const { body } = await get();

    expect(body.data.bills[0]).toMatchObject({
      name: "Untitled bill",
      category: "uncategorised",
      provider: null,
    });
  });

  it("drops a bill whose amount is unusable, and counts it", async () => {
    // `BillMonthly.amount` is typed `number`. A NaN reaching it serialises as
    // JSON `null`, so a consumer doing arithmetic on the documented shape gets
    // silent nonsense. The bill is dropped rather than emitted broken.
    mockBills.mockResolvedValue({
      data: [
        { ...billRow, id: "ok", amount: 90 },
        { ...billRow, id: "bad", amount: "not a number" },
      ],
      error: null,
    });

    const { body } = await get();

    expect(body.data.monthlyTotal).toBe(90);
    expect(body.data.bills.map((b: { id: string }) => b.id)).toEqual(["ok"]);
    expect(body._meta.unusableAmountCount).toBe(1);
    for (const bill of body.data.bills) {
      expect(typeof bill.amount).toBe("number");
    }
  });

  it("returns no savings estimate, probability, usage score or tips", async () => {
    const { body } = await get();

    // The removed fabrications, asserted as absent rather than zeroed.
    expect(body.data.negotiationOpportunities).toBeUndefined();
    expect(body.data.subscriptionOptimizations).toBeUndefined();
    expect(body.data.dueDateOptimizations).toBeUndefined();
    expect(body.data.totalPotentialSavings).toBeUndefined();
    expect(body.data.optimizationScore).toBeUndefined();
    for (const bill of body.data.bills) {
      expect(bill.estimatedSavings).toBeUndefined();
      expect(bill.successProbability).toBeUndefined();
      expect(bill.tips).toBeUndefined();
      expect(bill.usageScore).toBeUndefined();
      expect(bill.recommendation).toBeUndefined();
    }
    expect(body._meta.unsupportedFields).toEqual(
      expect.arrayContaining([
        "estimatedSavings",
        "successProbability",
        "tips",
        "usageScore",
        "recommendation",
      ]),
    );
  });

  it("degrades rather than reporting a failed read as a user with no bills", async () => {
    mockBills.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    const { response, body } = await get();

    // 503, so the failure is visible to monitoring rather than hiding behind
    // an HTTP success; `degraded` is what tells the client it is not a user
    // with no bills.
    expect(response.status).toBe(503);
    expect(body.degraded).toBe(true);
    expect(body.success).toBe(false);
    expect(body._meta.fallback).toBe(true);
    expect(body.data.bills).toEqual([]);
  });

  it("degrades when the negotiation history cannot be read", async () => {
    mockOutcomes.mockResolvedValue({
      data: null,
      error: { message: "permission denied" },
    });

    const { body } = await get();

    // A missing history is not "never negotiated".
    expect(body.degraded).toBe(true);
  });

  it("treats a caller with no bills as no bills, not as degraded", async () => {
    mockBills.mockResolvedValue({ data: [], error: null });

    const { body } = await get();

    expect(body.degraded).toBeUndefined();
    expect(body.data.monthlyTotal).toBe(0);
    expect(body._meta.billsAnalyzed).toBe(0);
  });

  it("should return 401 for unauthenticated request", async () => {
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: false,
      user: null,
    });
    const { response, body } = await get();

    expect(response.status).toBe(401);
    expect(body.error).toBe("Unauthorized");
  });

  it("should return 403 for user without permission", async () => {
    (rbac.hasPermission as jest.Mock).mockReturnValue(false);
    const { response, body } = await get();

    expect(response.status).toBe(403);
    expect(body.error).toContain("Forbidden");
  });
});

describe("negative-auth – /api/financial/bills/optimizations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("GET returns 401 when the request is not authenticated (TASK-AUTH-03c)", async () => {
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: false,
      user: null,
    });
    const res = await GET(
      createMockRequest(
        "http://localhost:3000/api/financial/bills/optimizations",
      ),
    );
    expect(res.status).toBe(401);
  });
});
