import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

import BacktestResultsPage from "../page";

const mockFetch = jest.fn();
const row = (over: Record<string, unknown>) => ({
  id: "b1",
  strategy_name: "Alpha",
  start_date: "2026-01-01",
  end_date: "2026-06-01",
  initial_capital: 10000,
  symbols: ["ACME"],
  total_return: 1000,
  annualized_return: null,
  sharpe_ratio: 1,
  sortino_ratio: null,
  max_drawdown: 5,
  win_rate: 0.5,
  profit_factor: null,
  total_trades: 10,
  equity_curve: [1, 2, 3],
  created_at: "2026-06-02",
  ...over,
});

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("Backtest results", () => {
  it("has labelled filters, keyboard sorting and expandable rows", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [row({}), row({ id: "b2", strategy_name: "Beta", total_return: 4000 })],
        count: 2,
      }),
    });
    render(<BacktestResultsPage />);

    expect(screen.getByLabelText("Filter by strategy name")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter by symbol")).toBeInTheDocument();
    expect(
      await screen.findByRole("region", { name: "Backtest results" }),
    ).toHaveAttribute("tabindex", "0");

    fireEvent.click(screen.getByRole("button", { name: "Return" }));
    expect(screen.getByRole("columnheader", { name: "Return" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    const rows = screen.getAllByRole("button", { name: /Details for/ });
    expect(rows[0]).toHaveAccessibleName("Details for Beta");

    fireEvent.click(rows[0]);
    expect(rows[0]).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Equity Curve")).toBeInTheDocument();
    // Ratios the run did not produce are not filled in.
    expect(screen.getAllByText("N/A")).toHaveLength(3);
  });

  it("shows returns and drawdown in the units the engine saved", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [row({ total_return: 500, max_drawdown: 12.34, annualized_return: 7.5, win_rate: 0.6 })],
        count: 1,
      }),
    });
    render(<BacktestResultsPage />);
    const table = await screen.findByRole("region", { name: "Backtest results" });
    expect(table).toHaveTextContent("5.0%"); // $500 on $10,000
    expect(table).toHaveTextContent("12.3%");
    expect(table).toHaveTextContent("60%");
    fireEvent.click(screen.getByRole("button", { name: "Details for Alpha" }));
    expect(table).toHaveTextContent("7.5%");
    expect(table).not.toHaveTextContent("50000");
  });

  it("shows an empty state, and an error is announced", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: [], count: 0 }),
    });
    render(<BacktestResultsPage />);
    expect(
      await screen.findByRole("heading", { level: 2, name: "No backtest results" }),
    ).toBeInTheDocument();

    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: "Results are down" }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Results are down");
    expect(screen.queryByText("No backtest results")).not.toBeInTheDocument();
  });
});
