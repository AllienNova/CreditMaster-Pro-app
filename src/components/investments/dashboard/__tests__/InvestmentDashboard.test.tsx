import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import { InvestmentDashboard } from "../InvestmentDashboard";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
jest.mock("../../charts/AdvancedChartContainer", () => ({
  AdvancedChartContainer: ({ symbol }: { symbol: string }) => (
    <div>chart {symbol}</div>
  ),
}));
jest.mock("../../alerts/AlertsPanel", () => ({
  AlertsPanel: ({ onClose }: { onClose: () => void }) => (
    <button onClick={onClose}>close alerts</button>
  ),
}));

const HOLDINGS = "http://localhost/api/investments/holdings";
const QUOTES = "http://localhost/api/investments/quotes";
const PATTERNS = "http://localhost/api/investments/patterns";

function serve(holdings: unknown[], quotes: unknown[] = []) {
  server.use(
    rest.get(HOLDINGS, (_q, res, ctx) => res(ctx.json({ data: holdings }))),
    rest.get(QUOTES, (_q, res, ctx) => res(ctx.json({ data: quotes }))),
  );
}

function watch(...symbols: string[]) {
  localStorage.setItem(
    "investment-watchlist",
    JSON.stringify(symbols.map((symbol) => ({ symbol }))),
  );
}

describe("InvestmentDashboard", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("shows empty states, not a sample portfolio, for a new user", async () => {
    serve([]);
    render(<InvestmentDashboard />);
    expect(await screen.findByText("No holdings yet")).toBeInTheDocument();
    expect(screen.getByText("Your watchlist is empty")).toBeInTheDocument();
    expect(screen.queryByText(/\$|AAPL/)).not.toBeInTheDocument();
  });

  it("adds up the user's own holdings", async () => {
    serve([
      { totalValue: 1200, totalCost: 1000 },
      { totalValue: 300, totalCost: 500 },
      { totalValue: 150, totalCost: 0 },
    ]);
    render(<InvestmentDashboard />);
    expect(await screen.findByText("$1,650.00")).toBeInTheDocument();
    expect(screen.getByText("$1,500.00")).toBeInTheDocument();
    expect(screen.getByText("+$150.00")).toBeInTheDocument();
    expect(screen.getByText("+10.00%")).toBeInTheDocument();
  });

  it("offers a retry when holdings fail to load", async () => {
    server.use(rest.get(HOLDINGS, (_q, res, ctx) => res(ctx.status(500))));
    render(<InvestmentDashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not load your investments",
    );
    serve([]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No holdings yet")).toBeInTheDocument();
  });

  it("marks a symbol the quote service cannot price", async () => {
    watch("MSFT", "ZZZZ");
    serve(
      [],
      [
        {
          symbol: "MSFT",
          name: "Microsoft",
          price: 10,
          change: -1,
          changePercent: -9.09,
        },
      ],
    );
    render(<InvestmentDashboard />);
    expect(await screen.findByText("$10.00 (-9.09%)")).toBeInTheDocument();
    expect(screen.getByText("Price unavailable")).toBeInTheDocument();
  });

  it("keeps the holdings when quotes fail", async () => {
    watch("MSFT");
    serve([{ totalValue: 5, totalCost: 5 }]);
    server.use(rest.get(QUOTES, (_q, res, ctx) => res(ctx.status(502))));
    render(<InvestmentDashboard />);
    expect(await screen.findByText("Price unavailable")).toBeInTheDocument();
    expect(screen.getByText("Your holdings")).toBeInTheDocument();
  });

  it.each(["not json", '{"a":1}'])("ignores a bad saved watchlist: %s", async (raw) => {
    localStorage.setItem("investment-watchlist", raw);
    serve([]);
    render(<InvestmentDashboard />);
    expect(
      await screen.findByText("Your watchlist is empty"),
    ).toBeInTheDocument();
  });

  it("asks for a symbol before analysis, and closes alerts", async () => {
    serve([]);
    render(<InvestmentDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "analysis" }));
    expect(screen.getByText("Choose a symbol")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "alerts" }));
    fireEvent.click(screen.getByText("close alerts"));
    expect(await screen.findByText("No holdings yet")).toBeInTheDocument();
  });

  it("reports a failed pattern check, then lists what was found", async () => {
    watch("MSFT");
    serve([]);
    server.use(rest.post(PATTERNS, (_q, res, ctx) => res(ctx.status(500))));
    render(<InvestmentDashboard />);
    fireEvent.click(await screen.findByRole("button", { name: "Analyze MSFT" }));
    expect(screen.getByText("chart MSFT")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Find patterns" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("MSFT");

    server.use(
      rest.post(PATTERNS, (_q, res, ctx) =>
        res(
          ctx.json({
            patterns: [
              {
                type: "double_bottom",
                direction: "bullish",
                description: "Two lows",
              },
            ],
          }),
        ),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Patterns found (1)")).toBeInTheDocument();
    expect(screen.getByText("double bottom (bullish)")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
