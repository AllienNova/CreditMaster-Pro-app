/**
 * The trading components no route reaches yet: PCTTScreen, WatchlistScreen and
 * the Opportunity Radar. Given nothing, each must show nothing. They used to
 * fill in with random prices, scores and "agent" messages.
 */

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { api } from "../../services/api/client";
import {
  BARS_NEEDED,
  PCTTScreen,
  averageTrueRange,
  efficiencyRatio,
  findPivots,
  fitTrendline,
} from "../../components/trading/PCTTScreen";
import { WatchlistScreen, type WatchlistItem } from "../../components/trading/WatchlistScreen";
import { OpportunityRadar } from "../../components/trading/OpportunityRadar";
import { OpportunityRadarScreen } from "../../components/trading/OpportunityRadarScreen";

// Hoisted above the imports by babel-jest.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});
const client = api as unknown as Record<"get" | "post" | "put" | "patch" | "delete", jest.Mock>;
const failed = {
  success: false,
  error: { code: "NETWORK_ERROR", message: "Network request failed" },
};
const pending = () => new Promise<never>(() => undefined);
/** A zigzag with a period of 12 bars around 100, drifting up by `drift` a bar. */
const zigzag = (count: number, drift = 0) =>
  Array.from({ length: count }, (_, i) => {
    const mid = 100 + drift * i + Math.abs((i % 12) - 6);
    return {
      timestamp: Date.UTC(2026, 0, 1, 12) + i * 86400000,
      open: mid,
      high: mid + 1,
      low: mid - 1,
      close: mid + (i % 2 ? 0.2 : -0.2),
      volume: 10,
    };
  });

describe("Trendlines", () => {
  it.each([0, 1, BARS_NEEDED - 1])("draws nothing from %i bars", (count) => {
    render(<PCTTScreen symbol="MSFT" data={zigzag(count)} />);
    expect(screen.getByText(count === 0 ? "No price data" : "Not enough price data")).toBeTruthy();
    expect(screen.queryByText(/\$/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("finds level support and resistance in a level zigzag", () => {
    const data = zigzag(80);
    const atr = averageTrueRange(data);
    const support = fitTrendline(findPivots(data), "low", atr);
    const resistance = fitTrendline(findPivots(data), "high", atr);
    expect(support?.slope).toBeCloseTo(0);
    expect(support?.intercept).toBeCloseTo(99);
    expect(resistance?.intercept).toBeCloseTo(107);
    expect(efficiencyRatio(data)).toBeLessThan(0.3);
  });

  it("describes what happened and offers no trade", () => {
    const view = render(<PCTTScreen symbol="MSFT" data={zigzag(80)} />);
    expect(screen.getByLabelText(/^Support line now: \$99\.00, touched \d+ times$/)).toBeTruthy();
    expect(screen.getByLabelText("Direction over 20 bars: Back and forth")).toBeTruthy();
    expect(screen.queryByText(/confidence|signal|AI /i)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();

    view.rerender(<PCTTScreen symbol="MSFT" data={zigzag(21, 5)} />);
    expect(screen.getByLabelText("Direction over 20 bars: Mostly up")).toBeTruthy();
    view.rerender(<PCTTScreen symbol="MSFT" data={zigzag(21, -5)} />);
    expect(screen.getByLabelText("Direction over 20 bars: Mostly down")).toBeTruthy();
    expect(screen.getByLabelText("Support line now: Too few turning points")).toBeTruthy();
  });

  it("says nothing moved when nothing did", () => {
    const flat = zigzag(30).map((bar) => ({ ...bar, open: 5, high: 5, low: 5, close: 5 }));
    expect(efficiencyRatio(flat)).toBe(0);
    render(<PCTTScreen symbol="MSFT" data={flat} />);
    expect(screen.getByLabelText("Average range over 14 bars: $0.00")).toBeTruthy();
  });
});

const ITEMS: WatchlistItem[] = [
  { symbol: "NVDA", name: "Nvidia", price: 10, changePercent: -1, signal: "sell", priceHistory: [3, 1] },
  { symbol: "AAPL", name: "Apple", price: null, changePercent: null, priceHistory: [] },
  {
    symbol: "MSFT",
    name: "Microsoft",
    price: 20,
    changePercent: 2.5,
    signal: "buy",
    signalStrength: 0.6,
    priceHistory: [1, 2],
  },
];
const symbols = () => screen.getAllByText(/^(NVDA|AAPL|MSFT)$/).map((node) => node.props.children);

describe("Watchlist", () => {
  it("says what is known about each symbol, and has no buttons nobody handles", () => {
    render(<WatchlistScreen items={ITEMS} />);
    expect(
      screen.getByLabelText(
        "MSFT, Microsoft. Price $20.00. Change +2.50%. Signal: buy, engine score 60%",
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("AAPL, Apple. Price Not available. Change Not available"),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(Buy|Sell) / })).toBeNull();
  });

  it("sorts and searches", () => {
    render(<WatchlistScreen items={ITEMS} />);
    expect(symbols()).toEqual(["AAPL", "MSFT", "NVDA"]);
    fireEvent.press(screen.getByRole("button", { name: "Sort by change" }));
    expect(symbols()).toEqual(["MSFT", "NVDA", "AAPL"]);
    fireEvent.press(screen.getByRole("button", { name: "Sort by signal" }));
    expect(symbols()).toEqual(["MSFT", "NVDA", "AAPL"]);
    fireEvent.changeText(screen.getByLabelText("Search your watchlist"), "app");
    expect(symbols()).toEqual(["AAPL"]);
    fireEvent.changeText(screen.getByLabelText("Search your watchlist"), "zzz");
    expect(screen.getByText("No matching symbols")).toBeTruthy();
  });

  it("names the symbol each button acts on", () => {
    const onItemPress = jest.fn();
    const onTradePress = jest.fn();
    render(<WatchlistScreen items={ITEMS} onItemPress={onItemPress} onTradePress={onTradePress} />);
    fireEvent.press(screen.getByRole("button", { name: /^NVDA, Nvidia/ }));
    expect(onItemPress).toHaveBeenCalledWith("NVDA");
    fireEvent.press(screen.getByRole("button", { name: "Buy NVDA" }));
    fireEvent.press(screen.getByRole("button", { name: "Sell MSFT" }));
    expect(onTradePress.mock.calls).toEqual([
      ["NVDA", "buy"],
      ["MSFT", "sell"],
    ]);
  });

  it("tells loading, empty and failed apart", async () => {
    const onRefresh = jest.fn(() => Promise.resolve());
    const view = render(<WatchlistScreen items={[]} loading />);
    expect(screen.getByLabelText("Loading your watchlist")).toBeTruthy();
    view.rerender(<WatchlistScreen items={[]} onRefresh={onRefresh} />);
    expect(screen.getByText("Your watchlist is empty")).toBeTruthy();
    view.rerender(<WatchlistScreen items={[]} error="No answer." onRefresh={onRefresh} />);
    expect(screen.queryByText("Your watchlist is empty")).toBeNull();
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "Try again" })));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

const RANKED = {
  rank: 1,
  symbol: "MSFT",
  assetClass: "stocks" as const,
  score: 0.61,
  scoreBreakdown: { liquidity: 0.9, pcttFitness: 0.4, opportunity: 0.3, realizedEdge: 0.5, userFit: 1 },
  regime: "trend_up" as const,
  event: "idle",
  isPCTTReady: false,
  isActive: true,
  inCooldown: true,
};

describe("Opportunity Radar", () => {
  it("shows nothing when it is given nothing", () => {
    render(<OpportunityRadar rankings={[]} />);
    expect(screen.getByText("No ranked instruments")).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("shows the scores it was given, read only", () => {
    render(<OpportunityRadar rankings={[RANKED]} />);
    expect(screen.getByLabelText("Overall score: 61%")).toBeTruthy();
    expect(screen.getByText("Watched by the engine")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Show MSFT scores" }));
    expect(screen.getByLabelText("Past results: 50%")).toBeTruthy();
    expect(screen.getByText(/no track record/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /add|remove|open/i })).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Show crypto" }));
    expect(screen.getByText("No crypto ranked")).toBeTruthy();
  });

  const serve = (rankings: unknown) =>
    client.get.mockImplementation((path: string) =>
      Promise.resolve(
        path.includes("action=rankings")
          ? rankings
          : path.includes("action=active")
            ? { success: true, data: { activeSymbols: ["MSFT"] } }
            : {
                success: true,
                data: {
                  events: [
                    { id: "e1", symbol: "MSFT", reason: "Score rose", timestamp: "2026-12-01T12:00:00Z" },
                  ],
                },
              },
      ),
    );

  it("loads, fails, tries again, and opens the real chart", async () => {
    client.get.mockImplementation(pending);
    const first = render(<OpportunityRadarScreen />);
    expect(screen.getByLabelText("Loading rankings")).toBeTruthy();
    first.unmount();

    serve(failed);
    const view = render(<OpportunityRadarScreen />);
    expect(await screen.findByText("We couldn't load the rankings")).toBeTruthy();

    serve({ success: true, data: { rankings: [RANKED] } });
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("MSFT: Score rose")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Open MSFT chart" }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/trading/chart",
      params: { symbol: "MSFT" },
    });

    serve(failed);
    await act(async () => {
      view.UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(screen.getByText(/These may be out of date/)).toBeTruthy();
    // Nothing here may change the list every user shares.
    expect(client.post).not.toHaveBeenCalled();
  });
});
