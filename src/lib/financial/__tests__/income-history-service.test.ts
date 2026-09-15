import { getIncomeHistory } from "@/lib/financial/income-history-service";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: jest.fn(),
}));

const now = new Date("2026-09-08T12:00:00Z");
const row = {
  date: "2026-08-01",
  amount: -1,
  name: "Salary",
  merchant_name: null,
  category: ["Payroll"],
  is_pending: false,
};
const query = {
  from: jest.fn(),
  select: jest.fn(),
  eq: jest.fn(),
  lt: jest.fn(),
  gte: jest.fn(),
  order: jest.fn(),
  range: jest.fn(),
};

describe("getIncomeHistory", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    for (const method of [
      query.from,
      query.select,
      query.eq,
      query.lt,
      query.gte,
      query.order,
    ]) {
      method.mockReturnValue(query);
    }
    (getServiceRoleClient as jest.Mock).mockReturnValue(query);
  });

  it("scopes every page to the authenticated owner and reads beyond the row limit", async () => {
    query.range
      .mockResolvedValueOnce({
        data: Array.from({ length: 1000 }, () => row),
        error: null,
      })
      .mockResolvedValueOnce({ data: [row], error: null });
    const result = await getIncomeHistory("owner", "3", now);
    expect(result.totalCents).toBe(100100);
    expect(result.sources[0].paymentCount).toBe(1001);
    expect(query.eq.mock.calls).toEqual([
      ["user_id", "owner"],
      ["is_pending", false],
      ["user_id", "owner"],
      ["is_pending", false],
    ]);
    expect(query.gte.mock.calls).toEqual([
      ["date", "2026-06-01"],
      ["date", "2026-06-01"],
    ]);
    expect(query.lt.mock.calls).toEqual([
      ["amount", 0],
      ["date", "2026-09-01"],
      ["amount", 0],
      ["date", "2026-09-01"],
    ]);
    expect(query.range.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(query.order.mock.calls).toEqual([
      ["date", { ascending: true }],
      ["id", { ascending: true }],
      ["date", { ascending: true }],
      ["id", { ascending: true }],
    ]);
  });

  it("returns an explicit empty history", async () => {
    query.range.mockResolvedValue({ data: [], error: null });
    expect(await getIncomeHistory("owner", "6", now)).toMatchObject({
      totalCents: 0,
      sources: [],
    });
  });

  it("fails instead of returning a partial total when a later page fails", async () => {
    query.range
      .mockResolvedValueOnce({
        data: Array.from({ length: 1000 }, () => row),
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: "Database unavailable" },
      });
    await expect(getIncomeHistory("owner", "3", now)).rejects.toThrow(
      "Failed to fetch income history",
    );
  });

  it("rejects missing data and an absent owner", async () => {
    query.range.mockResolvedValue({ data: null, error: null });
    await expect(getIncomeHistory("owner", "3", now)).rejects.toThrow();
    query.from.mockClear();
    await expect(getIncomeHistory("", "3", now)).rejects.toThrow();
    expect(query.from).not.toHaveBeenCalled();
  });
});
