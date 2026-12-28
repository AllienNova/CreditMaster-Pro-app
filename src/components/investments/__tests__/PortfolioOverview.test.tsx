import { fireEvent, render, screen } from "@testing-library/react";
import PortfolioOverview from "../PortfolioOverview";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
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
  fireEvent.click(
    await screen.findByRole("button", { name: "Add Your First Holding" }),
  );
  expect(mockPush).toHaveBeenCalledWith("/investments/add-holding");
});

it("colours a gain and a loss, and leaves no change neutral", async () => {
  const row = (id: string, symbol: string, gainLoss: number) => ({
    ...holding,
    id,
    symbol,
    gainLoss,
    gainLossPercent: gainLoss / 10,
  });
  serve({
    holdings: [row("a", "UP", 50), row("b", "DOWN", -30), row("c", "FLAT", 0)],
  });
  render(<PortfolioOverview />);
  expect((await screen.findByText("+5.00%")).parentElement).toHaveClass(
    "text-green-700",
  );
  expect(screen.getByText("-3.00%").parentElement).toHaveClass("text-red-700");
  expect(screen.getByText("0.00%").parentElement).toHaveClass("text-gray-600");
});

it("opens the add form and asks for another chart period", async () => {
  serve({});
  render(<PortfolioOverview />);
  fireEvent.click(await screen.findByRole("button", { name: "Add Holding" }));
  expect(mockPush).toHaveBeenCalledWith("/investments/add-holding");
  fireEvent.click(screen.getByRole("button", { name: "3M" }));
  expect(
    await screen.findByRole("button", { name: "3M", pressed: true }),
  ).toBeInTheDocument();
  expect(global.fetch).toHaveBeenLastCalledWith(
    "/api/investments/portfolio?period=3M",
  );
});
