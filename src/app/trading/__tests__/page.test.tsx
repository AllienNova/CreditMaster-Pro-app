/** Trading dashboard: a section that failed to load must never read as zero. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import TradingDashboardPage from "../page";

const mockFetch = jest.fn();

const DATA: Record<string, unknown> = {
  positions: {
    openPositions: [
      {
        id: "p1",
        symbol: "ACME",
        side: "long",
        quantity: 10,
        avgEntryPrice: 100,
        currentPrice: 90,
        unrealizedPL: -100,
        unrealizedPLPercent: -0.1,
        marketValue: 900,
      },
    ],
  },
  orders: {
    openOrders: [
      {
        id: "o1",
        symbol: "GLOBEX",
        side: "buy",
        type: "limit",
        quantity: 3,
        limitPrice: 20,
        status: "open",
        createdAt: "2026-12-01",
      },
    ],
  },
  signals: {
    signals: [
      {
        id: "s1",
        symbol: "HOOLI",
        side: "long",
        source: "ta",
        confidence: 0.9,
        entryPrice: 12,
      },
    ],
  },
  risk: {
    portfolioHeat: 0.02,
    maxHeat: 0.06,
    heatUtilization: 0.33,
    currentDrawdown: 0.01,
    dailyPL: 5,
    dailyPLPercent: 0.001,
    riskLevel: "low",
    canTrade: true,
    blockReasons: [],
    killSwitch: { active: false },
  },
};

function serve(overrides: Record<string, unknown> = {}, failing: string[] = []) {
  mockFetch.mockImplementation(async (url: string) => {
    const key = Object.keys(DATA).find((k) => url.includes(`/trading/${k}`))!;
    if (failing.includes(key)) return { ok: false, json: async () => ({}) };
    return {
      ok: true,
      json: async () => ({ data: overrides[key] ?? DATA[key] }),
    };
  });
}

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("Trading dashboard", () => {
  it("shows the figures the API returned", async () => {
    serve();
    render(<TradingDashboardPage />);

    expect(await screen.findByText("ACME")).toBeInTheDocument();
    expect(screen.getByText("$900")).toBeInTheDocument();
    expect(screen.getByText("-$100")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Open positions" }),
    ).toHaveAttribute("tabindex", "0");

    fireEvent.click(screen.getByRole("button", { name: "Orders (1)" }));
    expect(screen.getByText("GLOBEX")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Signals (1)" }));
    expect(screen.getAllByText("HOOLI").length).toBeGreaterThan(0);
  });

  it("names what failed, shows no zero in its place, and retries", async () => {
    serve({}, ["positions", "risk"]);
    render(<TradingDashboardPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load your positions, risk figures.",
    );
    expect(
      screen.getByRole("button", { name: "Positions (--)" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
    expect(screen.queryByText("No open positions")).not.toBeInTheDocument();
    expect(
      screen.getByText("Your risk figures could not be loaded."),
    ).toBeInTheDocument();

    serve();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("ACME")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
    );
  });

  it("treats a dropped connection as a failure, not as an empty account", async () => {
    mockFetch.mockRejectedValue(new Error("offline"));
    render(<TradingDashboardPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("signals");
    expect(screen.queryByText("No open positions")).not.toBeInTheDocument();
  });

  it("shows empty states only when the API says there is nothing", async () => {
    serve({
      positions: { openPositions: [] },
      orders: { openOrders: [] },
      signals: { signals: [] },
    });
    render(<TradingDashboardPage />);

    expect(await screen.findByText("No open positions")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Orders (0)" }));
    expect(screen.getByText("No open orders")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Signals (0)" }));
    expect(screen.getByText("No active signals")).toBeInTheDocument();
  });

  it("offers no control that does nothing", async () => {
    serve();
    render(<TradingDashboardPage />);
    await screen.findByText("ACME");

    expect(
      screen.queryByRole("button", {
        name: /close all|cancel all|kill switch|execute trade|settings/i,
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
  });
});
