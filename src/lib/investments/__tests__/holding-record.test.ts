import {
  HOLDING_ASSET_TYPES,
  HoldingCreateSchema,
  HoldingUpdateSchema,
  addToPosition,
  readPosition,
  sortHoldings,
  toHolding,
  toPositionColumns,
  type HoldingRow,
} from "../holding-record";

const row: HoldingRow = {
  id: "h1",
  user_id: "u1",
  symbol: "AAPL",
  name: "Apple",
  asset_type: "stock",
  quantity: "10",
  average_cost: "100",
  current_price: "120",
  sector: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("toHolding", () => {
  it("reads the columns the table has", () => {
    expect(toHolding(row)).toMatchObject({
      shares: 10,
      averageCostBasis: 100,
      currentPrice: 120,
      isPricedAtCost: false,
      totalValue: 1200,
      totalCost: 1000,
      gainLoss: 200,
      sector: undefined,
    });
    expect(toHolding(row).gainLossPercent).toBeCloseTo(20);
  });

  it("carries a holding with no market price at cost and says so", () => {
    expect(toHolding({ ...row, current_price: null })).toMatchObject({
      currentPrice: 100,
      isPricedAtCost: true,
      gainLoss: 0,
    });
  });

  it("does not divide by a zero cost", () => {
    expect(toHolding({ ...row, average_cost: 0 }).gainLossPercent).toBe(0);
  });
});

describe("positions", () => {
  it("averages the cost when more is bought", () => {
    const position = addToPosition(readPosition(row), {
      shares: 30,
      averageCostBasis: 200,
    });
    expect(position).toEqual({
      quantity: 40,
      averageCost: 175,
      currentPrice: 120,
    });
  });

  it("stores the derived columns, with an unknown gain when there is no price", () => {
    expect(
      toPositionColumns({ quantity: 2, averageCost: 50, currentPrice: 60 }),
    ).toMatchObject({ current_value: 120, gain_loss: 20 });
    expect(
      toPositionColumns({ quantity: 2, averageCost: 50, currentPrice: null }),
    ).toEqual({
      quantity: 2,
      average_cost: 50,
      current_value: 100,
      gain_loss: null,
      gain_loss_percent: null,
    });
  });
});

describe("input", () => {
  const input = { symbol: " aapl ", shares: 1.5, averageCostBasis: 10 };

  it("normalises a symbol and defaults the asset type", () => {
    expect(HoldingCreateSchema.parse(input)).toEqual({
      symbol: "AAPL",
      shares: 1.5,
      averageCostBasis: 10,
      assetType: "stock",
    });
  });

  it.each([
    [{ symbol: "" }, "Enter a valid symbol."],
    [{ symbol: "../x" }, "Enter a valid symbol."],
    [{ shares: 0 }, "Enter a number of shares above 0."],
    [{ shares: -1 }, "Enter a number of shares above 0."],
    [{ shares: "5" }, "Enter a number of shares above 0."],
    [{ averageCostBasis: undefined }, "Enter a cost per share above 0."],
    [{ assetType: "option" }, "Choose an asset type."],
  ])("refuses %j", (change, message) => {
    const parsed = HoldingCreateSchema.safeParse({ ...input, ...change });
    expect(parsed.error?.issues[0].message).toBe(message);
  });

  it("needs something to change in an update", () => {
    expect(HoldingUpdateSchema.safeParse({}).success).toBe(false);
    expect(HoldingUpdateSchema.safeParse({ shares: 2 }).success).toBe(true);
  });

  it("offers only asset types the table accepts", () => {
    const tableCheck = ["stock", "etf", "mutual_fund", "bond", "crypto", "cash", "other"];
    expect(tableCheck).toEqual(expect.arrayContaining([...HOLDING_ASSET_TYPES]));
  });
});

describe("sortHoldings", () => {
  const holdings = [
    toHolding({ ...row, symbol: "B", quantity: 1, current_price: 300 }),
    toHolding({ ...row, symbol: "A", quantity: 5, current_price: 90 }),
    toHolding({ ...row, symbol: "C", quantity: 2, current_price: 110 }),
  ];
  const order = (by: string, direction: string) =>
    sortHoldings(holdings, by, direction)
      .map((h) => h.symbol)
      .join("");

  it.each([
    ["symbol", "asc", "ABC"],
    ["shares", "desc", "ACB"],
    ["value", "asc", "CBA"],
    ["totalValue", "desc", "ABC"],
    ["gainLoss", "desc", "BCA"],
    ["gainLossPercent", "asc", "ACB"],
    ["constructor", "asc", "ABC"],
  ])("by %s %s", (by, direction, expected) => {
    expect(order(by, direction)).toBe(expected);
  });
});
