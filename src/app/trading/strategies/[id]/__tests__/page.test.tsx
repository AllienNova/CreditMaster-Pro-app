import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("next/navigation", () => {
  const router = { push: () => undefined };
  return { useParams: () => ({ id: "s1" }), useRouter: () => router };
});

import StrategyDetailPage from "../page";

const mockFetch = jest.fn();
const base = {
  id: "s1",
  name: "Alpha",
  slug: "alpha",
  description: null,
  category: "momentum",
  config: {},
  risk_params: {},
  backtest_results: null,
  degradation_factor: null,
  is_system: false,
  is_public: false,
  is_active: true,
  usage_count: 0,
  user_id: "u1",
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
};

function serve(data: unknown, ok = true) {
  mockFetch.mockResolvedValue({
    ok,
    json: async () => (ok ? { data } : { error: "Strategy not found" }),
  });
}

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("Strategy detail", () => {
  it("says what is not set instead of guessing a risk level", async () => {
    serve(base);
    render(<StrategyDetailPage />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Alpha" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Not set")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Delete strategy" }));
    expect(screen.getByText(/cannot be undone/)).toBeInTheDocument();
  });

  it("shows N/A, never NaN, for backtest figures that are missing", async () => {
    serve({
      ...base,
      risk_params: {
        riskLevel: "high",
        timeframe: "intra_day",
        indicators: ["RSI"],
        idealConditions: ["high_volume"],
      },
      backtest_results: { totalReturn: 0.125 },
    });
    render(<StrategyDetailPage />);
    expect(await screen.findByText("12.5%")).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    expect(screen.getByText("high")).toBeInTheDocument();
    expect(screen.getByText("intra day")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Indicators" }),
    ).toBeInTheDocument();
  });

  it("formats the figures a full backtest has", async () => {
    serve({
      ...base,
      backtest_results: {
        totalReturn: -0.2,
        sharpeRatio: 1.234,
        maxDrawdown: 0.3,
        winRate: 0.6,
      },
    });
    render(<StrategyDetailPage />);
    expect(await screen.findByText("-20.0%")).toBeInTheDocument();
    expect(screen.getByText("30.0%")).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
  });

  it("announces a strategy that cannot be loaded under a page heading", async () => {
    serve(null, false);
    render(<StrategyDetailPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Strategy not found");
    expect(
      screen.getByRole("heading", { level: 1, name: "Strategy unavailable" }),
    ).toBeInTheDocument();
  });
});
