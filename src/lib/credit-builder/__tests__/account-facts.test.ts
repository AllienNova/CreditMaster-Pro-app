/** @jest-environment node */

const mockEq = jest.fn();
const mockFrom = jest.fn();

jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => ({ from: (...a: unknown[]) => mockFrom(...a) }),
}));

import { getAccountFacts, summarizeAccounts } from "../account-facts";

const NOW = Date.parse("2026-01-01T00:00:00Z");
const row = (
  account_type: string,
  account_subtype: string | null = null,
  opened_date: string | null = null,
) => ({ account_type, account_subtype, opened_date });

describe("summarizeAccounts", () => {
  it("knows nothing when no account is linked", () => {
    expect(summarizeAccounts([], NOW)).toEqual({
      installment: 0,
      revolving: 0,
      mortgage: 0,
      creditAccounts: 0,
      datedAccounts: 0,
      averageAgeYears: null,
      oldestAgeYears: null,
    });
  });

  it("does not count a bank account as credit", () => {
    const facts = summarizeAccounts(
      [row("depository", "checking", "2000-01-01")],
      NOW,
    );
    expect(facts.creditAccounts).toBe(0);
    expect(facts.averageAgeYears).toBeNull();
  });

  it("counts a mortgage once, as a mortgage", () => {
    const facts = summarizeAccounts([row("loan", "mortgage")], NOW);
    expect(facts).toMatchObject({
      mortgage: 1,
      installment: 0,
      creditAccounts: 1,
    });
  });

  it("sorts cards, loans and lines of credit into their kinds", () => {
    const facts = summarizeAccounts(
      [
        row("credit", "credit card"),
        row("loan", "auto"),
        row("loan", "line of credit"),
      ],
      NOW,
    );
    expect(facts).toMatchObject({ revolving: 2, installment: 1 });
  });

  it("averages only accounts with a usable opening date", () => {
    const facts = summarizeAccounts(
      [
        row("credit", "credit card", "2016-01-01T00:00:00Z"),
        row("loan", "auto", "2024-01-01T00:00:00Z"),
        row("credit", "credit card", null),
        row("credit", "credit card", "2030-01-01T00:00:00Z"),
        row("credit", "credit card", "not a date"),
      ],
      NOW,
    );
    expect(facts.datedAccounts).toBe(2);
    expect(facts.averageAgeYears).toBeCloseTo(6, 1);
    expect(facts.oldestAgeYears).toBeCloseTo(10, 1);
  });
});

describe("getAccountFacts", () => {
  beforeEach(() => {
    mockFrom.mockReturnValue({ select: () => ({ eq: mockEq }) });
  });

  it("reads only the caller's accounts", async () => {
    mockEq.mockResolvedValue({ data: [row("credit")], error: null });
    const facts = await getAccountFacts("user-1");
    expect(mockFrom).toHaveBeenCalledWith("financial_accounts");
    expect(mockEq).toHaveBeenCalledWith("user_id", "user-1");
    expect(facts.revolving).toBe(1);
  });

  it("throws when the read fails instead of reporting no accounts", async () => {
    mockEq.mockResolvedValue({ data: null, error: new Error("db down") });
    await expect(getAccountFacts("user-1")).rejects.toThrow("db down");
  });
});
