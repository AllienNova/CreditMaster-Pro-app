import { render, screen } from "@testing-library/react";
import PortfolioOverview from "../PortfolioOverview";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
const mockUser = { id: "u1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

const holding = {
  id: "h1",
  symbol: "AAPL",
  name: "Apple",
  shares: 10,
  averageCostBasis: 100,
  currentPrice: 100,
  totalValue: 1000,
  totalCost: 1000,
  gainLoss: 0,
  gainLossPercent: 0,
  assetType: "stock",
};

function serve(change: object) {
  const data = {
    totalValue: 1000,
    totalCost: 1000,
    totalGainLoss: 0,
    totalGainLossPercent: 0,
    dayChange: null,
    dayChangePercent: null,
    holdings: [holding],
    allocation: [],
    performanceHistory: [],
    ...change,
  };
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ success: true, data }),
  })) as unknown as typeof fetch;
}

it("says today's change and the chart are unavailable without prices", async () => {
  serve({});
  render(<PortfolioOverview />);
  expect(await screen.findByText("Unavailable")).toBeInTheDocument();
  expect(screen.getByText(/could not get today's prices/)).toBeInTheDocument();
  expect(screen.getByText(/could not get past prices/)).toBeInTheDocument();
});

it("shows today's change when it is known", async () => {
  serve({
    dayChange: -20,
    dayChangePercent: -2,
    performanceHistory: [{ date: "2026-01-01", value: 1000 }],
  });
  render(<PortfolioOverview />);
  expect(await screen.findByText("-2.00%")).toBeInTheDocument();
  expect(screen.queryByText("Unavailable")).not.toBeInTheDocument();
});

it("offers a first holding when there are none", async () => {
  serve({ holdings: [] });
  render(<PortfolioOverview />);
  expect(
    await screen.findByRole("button", { name: "Add Your First Holding" }),
  ).toBeInTheDocument();
});
