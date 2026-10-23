/**
 * resetCreditsForTier: what a paid invoice renews. The tier's credits plus live
 * add-ons, applied once per invoice through the keyed reset (ADR-0017).
 */
const mockResetMonthlyAllowance = jest.fn();
const mockAddonQuery = jest.fn();
const mockStatusFilter = jest.fn();

jest.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      select: () => ({
        eq: (_column: string, userId: string) => ({
          in: (column: string, statuses: string[]) => {
            mockStatusFilter(table, userId, column, statuses);
            return mockAddonQuery();
          },
        }),
      }),
    }),
  },
}));

jest.mock("../credit-service", () => ({
  creditService: {
    resetMonthlyAllowance: (...args: unknown[]) =>
      mockResetMonthlyAllowance(...args),
  },
}));

import { resetCreditsForTier } from "../credit-reset";

describe("resetCreditsForTier", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResetMonthlyAllowance.mockResolvedValue({
      newBalance: 20000,
      alreadyApplied: false,
    });
  });

  it("renews the tier's credits plus live add-ons, keyed by the invoice", async () => {
    mockAddonQuery.mockResolvedValue({
      data: [{ credits_per_period: 3000 }, { credits_per_period: 2000 }],
    });

    const result = await resetCreditsForTier("user-1", "pro", "in_123");

    expect(mockStatusFilter).toHaveBeenCalledWith(
      "addon_subscriptions",
      "user-1",
      "status",
      ["active", "trialing"],
    );
    expect(mockResetMonthlyAllowance).toHaveBeenCalledWith(
      "user-1",
      15000 + 3000 + 2000,
      "in_123",
    );
    expect(result).toEqual({ newBalance: 20000, alreadyApplied: false });
  });

  it("renews nothing from a failed add-on lookup, so the redelivery grants it all", async () => {
    // The reset applies once per invoice. Renewing 15,000 from a lookup that
    // failed would record the invoice as applied, and the redelivery Stripe
    // sends once the database answers would change nothing: 5,000 lost.
    mockAddonQuery.mockResolvedValueOnce({
      data: null,
      error: { message: "connection reset" },
    });

    await expect(
      resetCreditsForTier("user-1", "pro", "in_123"),
    ).rejects.toThrow("Failed to read add-on subscriptions: connection reset");
    expect(mockResetMonthlyAllowance).not.toHaveBeenCalled();

    mockAddonQuery.mockResolvedValueOnce({
      data: [{ credits_per_period: 5000 }],
      error: null,
    });

    await resetCreditsForTier("user-1", "pro", "in_123");

    expect(mockResetMonthlyAllowance).toHaveBeenCalledTimes(1);
    expect(mockResetMonthlyAllowance).toHaveBeenCalledWith(
      "user-1",
      15000 + 5000,
      "in_123",
    );
  });

  it("renews the free allowance for a tier it does not know", async () => {
    mockAddonQuery.mockResolvedValue({ data: [] });

    await resetCreditsForTier("user-1", "enterprise", "in_456");

    expect(mockResetMonthlyAllowance).toHaveBeenCalledWith(
      "user-1",
      500,
      "in_456",
    );
  });

  it("renews the tier alone when there are no add-on rows", async () => {
    mockAddonQuery.mockResolvedValue({ data: null });

    await resetCreditsForTier("user-1", "standard", "in_789");

    expect(mockResetMonthlyAllowance).toHaveBeenCalledWith(
      "user-1",
      5000,
      "in_789",
    );
  });
});
