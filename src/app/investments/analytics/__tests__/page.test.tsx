import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

jest.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

import PortfolioAnalyticsPage from "../page";

type Answer = { status?: number; body: unknown };

const risk = {
  valueAtRisk: { var95: 412.4 },
  conditionalVaR: { cvar95: 580 },
  maxDrawdown: 0.123,
  volatility: { annualized: 0.182 },
  beta: 1.1,
  sharpeRatio: 0.75,
  metadata: { riskFreeRate: 0.04, benchmark: "SPY", observedDays: 98 },
};
const sector = (name: string, allocation: number) => ({ sector: name, allocation, value: 1, holdings: [] });

let answers: Record<string, Answer>;
const originalFetch = global.fetch;

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  answers = {
    "portfolio/default": { body: { portfolioId: "p1" } },
    "analytics/risk": { body: { data: risk } },
    "analytics/diversification": {
      body: {
        data: {
          numberOfHoldings: 2,
          largestHolding: { symbol: "AAA", allocation: 75 },
          top5Allocation: 100,
          numberOfSectors: 1,
          sectors: [sector("real_estate", 75), sector("unclassified", 25)],
        },
      },
    },
    "analytics/correlation": {
      body: {
        data: {
          correlations: [{ symbol1: "AAA", symbol2: "BBB", correlation: 0.83 }],
          highlyCorrelatedPairs: [{ symbol1: "AAA", symbol2: "BBB", correlation: 0.83 }],
        },
      },
    },
    "analytics/rebalance": {
      body: {
        data: {
          equalAllocation: 50,
          holdings: [
            { symbol: "AAA", value: 7500, allocation: 75, differenceValue: 2500 },
            { symbol: "BBB", value: 2500, allocation: 25, differenceValue: -2500 },
          ],
        },
      },
    },
  };
  global.fetch = jest.fn(async (url: string) => {
    const key = Object.keys(answers).find((name) => url.includes(name)) ?? "";
    const { status = 200, body } = answers[key];
    return { ok: status < 400, status, json: async () => body };
  }) as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = originalFetch;
});

const urls = () => (global.fetch as jest.Mock).mock.calls.map(([url]) => url as string);

it("shows dollar losses as dollars and names the history behind them", async () => {
  render(<PortfolioAnalyticsPage />);
  expect(await screen.findByText("$412")).toBeInTheDocument();
  expect(screen.getByText("12.3%")).toBeInTheDocument();
  expect(screen.getByText("18.2%")).toBeInTheDocument();
  expect(screen.getByText(/98 days of past prices/)).toBeInTheDocument();
  expect(screen.getByText(/assumed 4% safe rate/)).toBeInTheDocument();
  expect(screen.queryByText(/risk level|recommend/i)).toBeNull();
});

it("says when a ratio cannot be worked out", async () => {
  answers["analytics/risk"].body = { data: { ...risk, beta: null, sharpeRatio: null } };
  render(<PortfolioAnalyticsPage />);
  expect(await screen.findAllByText("Not available")).toHaveLength(2);
});

it("fills both halves of the correlation matrix with the real ratios", async () => {
  render(<PortfolioAnalyticsPage />);
  const matrix = await screen.findByRole("region", { name: /Correlation between/ });
  const cells = within(matrix)
    .getAllByRole("row")
    .slice(1)
    .map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent));
  expect(cells).toEqual([["1", "0.83"], ["0.83", "1"]]);
});

it("compares with equal shares without suggesting a trade", async () => {
  render(<PortfolioAnalyticsPage />);
  expect(await screen.findByText("$2,500 above")).toBeInTheDocument();
  expect(screen.getByText("$2,500 below")).toBeInTheDocument();
  expect(screen.queryByText(/\bbuy\b|\bsell\b/i)).toBeNull();
});

it("labels sectors, including holdings with none known", async () => {
  render(<PortfolioAnalyticsPage />);
  expect(await screen.findByText("Real estate")).toBeInTheDocument();
  expect(screen.getByText("Sector not known")).toBeInTheDocument();
});

it("keeps the other sections when one cannot answer or fails", async () => {
  answers["analytics/correlation"] = { status: 422, body: { reason: "insufficient_holdings" } };
  answers["analytics/risk"] = { status: 500, body: {} };
  render(<PortfolioAnalyticsPage />);
  expect(await screen.findByText(/needs at least two/)).toBeInTheDocument();
  expect(await screen.findByText("$2,500 above")).toBeInTheDocument();
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Risk could not be loaded.");

  answers["analytics/risk"] = { body: { data: risk } };
  fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("$412")).toBeInTheDocument();
});

it("explains missing prices rather than offering a retry", async () => {
  const missing = { status: 422, body: { reason: "insufficient_prices" } };
  answers["analytics/risk"] = missing;
  answers["analytics/diversification"] = missing;
  render(<PortfolioAnalyticsPage />);
  await waitFor(() => expect(screen.getAllByText(/enough price history/)).toHaveLength(2));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("asks for the chosen period", async () => {
  render(<PortfolioAnalyticsPage />);
  fireEvent.change(await screen.findByLabelText("Price history"), { target: { value: "3M" } });
  await screen.findByText("$412");
  expect(urls().filter((url) => url.includes("timeHorizon=3M"))).toHaveLength(2);
});

it.each([
  ["no portfolio", "portfolio/default", { body: { portfolioId: null } }],
  ["an empty portfolio", "analytics/diversification", { status: 404, body: {} }],
])("offers to add a holding for %s and asks for nothing else", async (_name, key, answer) => {
  answers[key] = answer;
  render(<PortfolioAnalyticsPage />);
  expect(await screen.findByRole("link", { name: "Add a holding" })).toHaveAttribute("href", "/investments/add-holding");
  expect(urls().some((url) => url.includes("analytics/risk"))).toBe(false);
});

it("does not call a failed lookup an empty portfolio", async () => {
  answers["portfolio/default"] = { status: 500, body: {} };
  render(<PortfolioAnalyticsPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Your portfolio could not be loaded.");
  expect(screen.queryByText("No holdings yet")).toBeNull();
});
