/**
 * Adding, reading, editing and removing a holding, against tables that refuse
 * unknown columns. Every one of these steps failed before: the insert left out
 * the required portfolio, and the reads and the edit named missing columns.
 */

import { NextRequest } from "next/server";
import { HoldingsTables } from "@/lib/investments/__tests__/helpers/holdings-tables";

const mockTables = new HoldingsTables();
jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => ({
    from: (table: string) => mockTables.from(table),
  }),
}));

let mockUserId = "user-a";
jest.mock("@/lib/auth/api-guard", () => ({
  withAuth:
    (handler: (request: unknown, user: { id: string }) => unknown) =>
    (request: unknown) =>
      handler(request, { id: mockUserId }),
}));

const mockGetQuote = jest.fn();
const mockGetHistory = jest.fn();
jest.mock("@/lib/investments/market-data-service", () => ({
  marketDataService: {
    getQuote: (...args: unknown[]) => mockGetQuote(...args),
    getHistory: (...args: unknown[]) => mockGetHistory(...args),
  },
}));

import { GET as LIST, POST } from "../route";
import { DELETE, GET, PATCH } from "../[id]/route";
import { GET as PORTFOLIO } from "../../portfolio/route";

type Handler = (request: NextRequest) => Promise<Response>;

async function call(handler: unknown, path: string, body?: unknown) {
  const response = await (handler as Handler)({
    nextUrl: new URL(`http://localhost/api/investments/${path}`),
    json: async () => {
      if (body === undefined) throw new SyntaxError("no body");
      return body;
    },
  } as unknown as NextRequest);
  return { status: response.status, body: await response.json() };
}

const APPLE = {
  symbol: "aapl",
  name: "Apple",
  shares: 10,
  averageCostBasis: 100,
  assetType: "stock",
};

beforeEach(() => {
  mockTables.reset();
  mockUserId = "user-a";
  mockGetQuote.mockRejectedValue(new Error("no provider"));
  mockGetHistory.mockRejectedValue(new Error("no provider"));
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("adding", () => {
  it("creates the first portfolio, then the holding in it", async () => {
    const { status, body } = await call(POST, "holdings", APPLE);
    expect(status).toBe(201);
    expect(body.data).toMatchObject({
      symbol: "AAPL",
      shares: 10,
      averageCostBasis: 100,
      totalValue: 1000,
      isPricedAtCost: true,
    });
    expect(mockTables.portfolios).toHaveLength(1);
    expect(mockTables.holdings[0]).toMatchObject({
      portfolio_id: mockTables.portfolios[0].id,
      user_id: "user-a",
      current_value: 1000,
      current_price: null,
    });
  });

  it("reuses the portfolio for a second symbol", async () => {
    await call(POST, "holdings", APPLE);
    await call(POST, "holdings", { ...APPLE, symbol: "MSFT", name: undefined });
    expect(mockTables.portfolios).toHaveLength(1);
    expect(mockTables.holdings[1]).toMatchObject({ name: "MSFT" });
  });

  it("averages into a symbol already held", async () => {
    await call(POST, "holdings", APPLE);
    const { status, body } = await call(POST, "holdings", {
      ...APPLE,
      shares: 30,
      averageCostBasis: 200,
    });
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ shares: 40, averageCostBasis: 175 });
    expect(mockTables.holdings).toHaveLength(1);
  });

  it("does not add to another user's holding", async () => {
    await call(POST, "holdings", APPLE);
    mockUserId = "user-b";
    expect((await call(POST, "holdings", APPLE)).status).toBe(201);
    expect(mockTables.holdings.map((h) => h.quantity)).toEqual([10, 10]);
  });

  it.each([
    [{ ...APPLE, shares: -5 }, "Enter a number of shares above 0."],
    [undefined, undefined],
  ])("refuses bad input %#", async (input, message) => {
    const { status, body } = await call(POST, "holdings", input);
    expect(status).toBe(400);
    if (message) expect(body.error).toBe(message);
    expect(mockTables.holdings).toHaveLength(0);
  });

  it("reports a failed save without the database's words", async () => {
    mockTables.failure = "secret detail";
    const { status, body } = await call(POST, "holdings", APPLE);
    expect(status).toBe(500);
    expect(body.error).toBe("We could not save that holding.");
  });
});

describe("reading and changing", () => {
  let id: string;
  beforeEach(async () => {
    id = (await call(POST, "holdings", APPLE)).body.data.id;
  });

  it("lists the caller's holdings with real numbers, filtered and sorted", async () => {
    await call(POST, "holdings", { ...APPLE, symbol: "VTI", assetType: "etf", shares: 50 });
    const all = await call(LIST, "holdings?sortBy=totalValue&sortDir=desc");
    expect(all.body.data.map((h: { totalValue: number }) => h.totalValue)).toEqual([5000, 1000]);
    const etfs = await call(LIST, "holdings?assetType=etf");
    expect(etfs.body.total).toBe(1);
    mockUserId = "user-b";
    expect((await call(LIST, "holdings")).body.data).toEqual([]);
  });

  it("changes one figure and keeps the other", async () => {
    const { status, body } = await call(PATCH, `holdings/${id}`, { shares: 4 });
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ shares: 4, averageCostBasis: 100 });
    expect(mockTables.holdings[0]).toMatchObject({ current_value: 400 });
    await call(PATCH, `holdings/${id}`, { averageCostBasis: 50 });
    expect(mockTables.holdings[0]).toMatchObject({ quantity: 4, average_cost: 50 });
  });

  it("refuses an empty change", async () => {
    expect((await call(PATCH, `holdings/${id}`, {})).status).toBe(400);
  });

  it("hides another user's holding from every method", async () => {
    mockUserId = "user-b";
    expect((await call(GET, `holdings/${id}`)).status).toBe(404);
    expect((await call(PATCH, `holdings/${id}`, { shares: 1 })).status).toBe(404);
    expect((await call(DELETE, `holdings/${id}`)).status).toBe(404);
    expect(mockTables.holdings[0]).toMatchObject({ quantity: 10 });
  });

  it("reads and removes one", async () => {
    expect((await call(GET, `holdings/${id}`)).body.data.shares).toBe(10);
    expect((await call(DELETE, `holdings/${id}`)).status).toBe(200);
    expect(mockTables.holdings).toHaveLength(0);
  });

  it("reports failures from every method", async () => {
    mockTables.failure = "down";
    expect((await call(LIST, "holdings")).status).toBe(500);
    expect((await call(PATCH, `holdings/${id}`, { shares: 1 })).status).toBe(500);
    expect((await call(DELETE, `holdings/${id}`)).status).toBe(500);
    expect((await call(PORTFOLIO, "portfolio")).status).toBe(500);
  });
});

describe("the portfolio", () => {
  it("totals the holdings, and leaves an unread day change unknown", async () => {
    await call(POST, "holdings", APPLE);
    await call(POST, "holdings", { ...APPLE, symbol: "VTI", assetType: "etf", shares: 30 });
    const { body } = await call(PORTFOLIO, "portfolio");
    expect(body.data).toMatchObject({
      totalValue: 4000,
      totalCost: 4000,
      dayChange: null,
      dayChangePercent: null,
      performanceHistory: [],
      allocation: [
        { name: "ETFs", value: 3000, percentage: 75 },
        { name: "Stocks", value: 1000, percentage: 25 },
      ],
    });
    expect(body.performanceDataSource).toBe("unavailable");
  });

  it("is all zero with no holdings", async () => {
    const { body } = await call(PORTFOLIO, "portfolio?period=1Y");
    expect(body.data).toMatchObject({ totalValue: 0, totalGainLossPercent: 0, dayChange: 0 });
  });

  it("refuses an unknown period", async () => {
    expect((await call(PORTFOLIO, "portfolio?period=9Z")).status).toBe(400);
  });
});
