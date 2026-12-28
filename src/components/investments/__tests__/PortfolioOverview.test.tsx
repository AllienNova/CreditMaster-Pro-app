import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import PortfolioOverview from "../PortfolioOverview";

const mockPush = jest.fn();
const mockUser = { id: "user-1" };
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

const priced = {
  id: "h1",
  symbol: "AAA",
  name: "Alpha",
  shares: 10,
  averageCostBasis: 100,
  currentPrice: 120,
  totalValue: 1200,
  totalCost: 1000,
  gainLoss: 200,
  gainLossPercent: 20,
  assetType: "stock",
  isPricedAtCost: false,
};
const atCost = {
  ...priced,
  id: "h2",
  symbol: "BBB",
  name: "Beta",
  isPricedAtCost: true,
  currentPrice: 100,
  totalValue: 1000,
  gainLoss: 0,
  gainLossPercent: 0,
};
const portfolio = {
  dayChange: -12.5,
  dayChangePercent: -0.56,
  holdings: [priced, atCost],
  allocation: [{ name: "Stocks", value: 2200, percentage: 100 }],
  performanceHistory: [
    { date: "2026-12-01", value: 2100 },
    { date: "2026-12-24", value: 2200 },
  ],
};

const originalFetch = global.fetch;
const mockFetch = jest.fn();
const respond = (data: unknown, ok = true) =>
  mockFetch.mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    json: async () => ({ success: true, data }),
  });

beforeEach(() => {
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = originalFetch;
});

it("counts gain only over holdings with a saved price", async () => {
  respond(portfolio);
  render(<PortfolioOverview />);

  expect(await screen.findByTestId("portfolio-value")).toHaveTextContent(
    "$2,200.00",
  );
  expect(
    screen.getByText("1 holding with no saved price, valued at cost"),
  ).toBeInTheDocument();
  expect(screen.getByTestId("total-gain-loss")).toHaveTextContent("+20.00%");
  expect(screen.getByText("-$12.50")).toBeInTheDocument();

  const row = screen.getByRole("row", { name: /BBB/ });
  expect(within(row).getAllByText("Not available")).toHaveLength(2);
  expect(within(row).queryByText("$0.00")).not.toBeInTheDocument();
});

it("shows missing figures as not available, never as $0", async () => {
  respond({
    ...portfolio,
    dayChange: null,
    dayChangePercent: null,
    holdings: [
      {
        ...priced,
        shares: undefined,
        averageCostBasis: undefined,
        totalValue: null,
        totalCost: null,
        gainLoss: null,
        gainLossPercent: null,
      },
    ],
    allocation: [{ name: "Stocks", value: null, percentage: 0 }],
    performanceHistory: [],
  });
  render(<PortfolioOverview />);

  expect(await screen.findByTestId("portfolio-value")).toHaveTextContent(
    "Not available",
  );
  expect(screen.getByText(/Today's price is missing/)).toBeInTheDocument();
  expect(screen.getByText(/The split is not available/)).toBeInTheDocument();
  expect(
    screen.getByText("No price history is available for this period."),
  ).toBeInTheDocument();
  expect(screen.queryByText(/\$0/)).not.toBeInTheDocument();
});

it("offers to add a holding when there are none", async () => {
  respond({ ...portfolio, holdings: [] });
  render(<PortfolioOverview />);
  fireEvent.click(await screen.findByRole("button", { name: "Add holding" }));
  expect(mockPush).toHaveBeenCalledWith("/investments/holdings");
  expect(screen.queryByTestId("portfolio-value")).not.toBeInTheDocument();
});

it("shows a retry when the portfolio cannot be loaded", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  respond(null, false);
  render(<PortfolioOverview />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "We could not load your portfolio.",
  );
  respond(portfolio);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByTestId("portfolio-value")).toBeInTheDocument();
});

it("treats an answer without data as a failure", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  respond(undefined);
  render(<PortfolioOverview />);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
});

it("asks for the chosen period and marks it", async () => {
  respond(portfolio);
  render(<PortfolioOverview />);
  fireEvent.click(await screen.findByRole("button", { name: "2Y" }));
  await waitFor(() =>
    expect(mockFetch).toHaveBeenLastCalledWith(
      "/api/investments/portfolio?period=ALL",
    ),
  );
  expect(screen.getByRole("button", { name: "2Y" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    await screen.findByRole("table", {
      name: "Value of your current holdings at past prices",
    }),
  ).toBeInTheDocument();
});

it("links to research, signals and the analysis of a holding", async () => {
  respond(portfolio);
  render(<PortfolioOverview />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Research a stock" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "View signals" }));
  fireEvent.click(screen.getByRole("button", { name: "Analyze AAA" }));
  fireEvent.click(screen.getByRole("button", { name: "Add holding" }));
  expect(mockPush.mock.calls.flat()).toEqual([
    "/investments/research",
    "/investments/signals",
    "/investments/analyze/AAA",
    "/investments/holdings",
  ]);
});

it("shows a flat day as no change, not as missing", async () => {
  respond({ ...portfolio, dayChange: 0, dayChangePercent: 0 });
  render(<PortfolioOverview />);
  expect(await screen.findByText("$0.00")).toBeInTheDocument();
  expect(screen.getByText("0.00%")).toBeInTheDocument();
  expect(screen.queryByText(/Today's price is missing/)).toBeNull();
});
