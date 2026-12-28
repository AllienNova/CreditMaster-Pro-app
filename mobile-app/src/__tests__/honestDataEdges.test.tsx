/**
 * Edges the screen tests leave out: values the server left out, single items,
 * and failures that carry no reason. In each case nothing may be filled in.
 */

import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { api } from "../services/api/client";
import { openExternalUrl } from "../utils/openExternalUrl";
import ComparisonScreen from "../../app/reports/comparison";
import DebtStrategyScreen from "../../app/coach/debt-strategy";
import GuideDetailScreen from "../../app/help/guide-detail";
import ReportDetailScreen from "../../app/reports/[id]";
import { InsightCard, NudgeToast } from "../components/ai";
import { ChatInput } from "../components/chat/ChatInput";
import { EducationalTooltip } from "../components/onboarding/EducationalTooltip";
import { SignalFacts } from "../components/trading/SignalFacts";
import {
  calculateMACD,
  calculateRSI,
  loadPriceHistory,
} from "../components/trading/priceHistory";
import type { TradingSignal } from "../services/api/trading";
import { useCreditBalanceStore } from "../store/creditBalanceStore";
import { useCreditStore } from "../store/creditStore";
import {
  describeSavings,
  formatDay,
  formatDollars,
  formatMonths,
  goalPercent,
} from "../utils/coachMath";

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => {
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
  return { router, useRouter: () => router, useLocalSearchParams: () => mockParams };
});
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../utils/openExternalUrl", () => ({ openExternalUrl: jest.fn() }));
jest.mock("../services/api/client", () => {
  const mockClient = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  };
  return {
    __esModule: true,
    default: mockClient,
    api: mockClient,
    API_BASE_URL: "https://test/api",
  };
});

const client = api as unknown as Record<"get" | "post", jest.Mock>;
const ok = (data: unknown) => ({ success: true, data });

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

describe("coach arithmetic", () => {
  it("handles cents, singular units and a goal with no target", () => {
    expect(formatDollars(12.5)).toBe("$12.50");
    expect([0, 1, 12, 25].map(formatMonths)).toEqual([
      "0 months",
      "1 month",
      "1 year",
      "2 years and 1 month",
    ]);
    expect(goalPercent(50, 0)).toBe(0);
    expect(formatDay("2026-13-45")).toBeNull();
  });

  it("claims no saving against minimum payments that never finish", () => {
    const plan = { totalInterestPaid: 10, totalMonths: 60, interestSaved: 900 };
    expect(describeSavings({ ...plan, monthsSaved: 300 })).toBe(
      "Not available. Minimum payments alone take over 30 years.",
    );
    expect(describeSavings({ ...plan, monthsSaved: 1 })).toBe(
      "$900, 1 month sooner than minimum payments",
    );
  });
});

describe("price history", () => {
  const bar = (over: Record<string, unknown> = {}) => ({
    timestamp: 1000,
    open: 1,
    high: 2,
    low: 1,
    close: 2,
    volume: 5,
    ...over,
  });

  it("drops a bar with no time and never guesses a missing price", async () => {
    client.get.mockResolvedValue(
      ok({ data: [bar({ volume: null }), bar({ timestamp: null }), bar({ close: null }), null] }),
    );
    const res = await loadPriceHistory("ABC", "1d");
    expect(res.data).toEqual([bar({ volume: 0 })]);
  });

  it("works out falling, flat and too-short series", () => {
    const series = (closes: number[]) =>
      closes.map((close, i) => ({ ...bar({ timestamp: i }), close })) as never;
    expect(calculateRSI(series([3, 2, 1]), 2)[0].value).toBe(0);
    expect(calculateRSI(series([2, 2, 2]), 2)[0].value).toBe(50);
    expect(calculateRSI(series([2]), 2)).toEqual([]);
    expect(calculateMACD(series([1, 2, 3]))).toEqual([]);
  });
});

it("leaves out signal prices that were not sent, and numbers several targets", () => {
  const signal = {
    symbol: "ABC",
    side: "long",
    type: "entry",
    source: "rule",
    confidence: 0.6,
    targets: [10, 12],
  } as unknown as TradingSignal;
  render(<SignalFacts signal={signal} />);
  expect(screen.queryByText("Entry price")).toBeNull();
  expect(screen.queryByText("Stop loss")).toBeNull();
  expect(screen.getByText("Target price 1")).toBeTruthy();
  expect(screen.getByText("Target price 2")).toBeTruthy();
});

it("shows AI cards without controls that would do nothing", () => {
  const insight = { id: "i", priority: "low" as const, title: "T", description: "D" };
  const card = render(<InsightCard insight={insight} />);
  expect(screen.queryByRole("button")).toBeNull();
  card.unmount();
  render(
    <NudgeToast
      nudge={{ id: "n", title: "T", message: "M", actionLabel: "Go" }}
      onAccept={jest.fn()}
      onDismiss={jest.fn()}
    />,
  );
  expect(screen.queryByText("Go")).toBeNull();
  expect(screen.queryByText("Snooze")).toBeNull();
});

it("sends nothing when the message is only spaces", () => {
  const onSend = jest.fn();
  render(<ChatInput onSend={onSend} />);
  fireEvent.changeText(screen.getByLabelText("Message"), "   ");
  const button = screen.getByLabelText("Send message");
  expect(button.props.accessibilityState).toEqual({ disabled: true, busy: false });
  fireEvent.press(button);
  expect(onSend).not.toHaveBeenCalled();
});

it("offers no link in a help tip that has none, and closes", () => {
  render(<EducationalTooltip title="Score" content="What it is" />);
  fireEvent.press(screen.getByLabelText("Help: Score"));
  expect(screen.queryByLabelText("Learn more")).toBeNull();
  fireEvent.press(screen.getByLabelText("Close"));
  expect(screen.queryByText("What it is")).toBeNull();
});

it("opens a guide's source without reporting a problem", async () => {
  mockParams = { id: "credit-scores" };
  (openExternalUrl as jest.Mock).mockResolvedValue(true);
  render(<GuideDetailScreen />);
  await act(async () => {
    fireEvent.press(screen.getByLabelText(/What is a credit score/));
  });
  expect(openExternalUrl).toHaveBeenCalledWith(
    "https://www.consumerfinance.gov/ask-cfpb/what-is-a-credit-score-en-315/",
  );
  expect(screen.queryByText(/did not open/)).toBeNull();
});

describe("credit report", () => {
  const report = {
    id: "r1",
    score: 0,
    accounts: [{}, {}],
  };

  it("says unknown and not available, and shows a count the server has", async () => {
    mockParams = { id: "r1" };
    client.get.mockResolvedValue(ok(report));
    render(<ReportDetailScreen />);
    expect(await screen.findByText("Unknown bureau")).toBeTruthy();
    expect(screen.getByText("Not available")).toBeTruthy();
    expect(screen.queryByText(/Report Date/)).toBeNull();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.queryByTestId("report-accounts-empty")).toBeNull();
  });

  it("asks for nothing without an id", async () => {
    render(<ReportDetailScreen />);
    expect(await screen.findByText("This credit report could not be found.")).toBeTruthy();
    expect(client.get).not.toHaveBeenCalled();
  });
});

it("compares scores that have no date, and nothing when there is only one", async () => {
  const entry = (bureau: string, score: number) => ({ bureau, score, date: "" });
  const setScores = (scores: unknown[]) =>
    useCreditStore.setState({
      scores,
      scoreError: null,
      isLoadingScores: false,
      fetchScores: jest.fn(),
    } as never);
  setScores([entry("equifax", 700), entry("experian", 701)]);
  render(<ComparisonScreen />);
  expect(screen.getByText("The highest and lowest are 1 point apart.")).toBeTruthy();
  expect(screen.queryByText(/Dated/)).toBeNull();
  act(() => setScores([entry("equifax", 700)]));
  expect(screen.queryByText(/apart/)).toBeNull();
});

it("treats an empty extra payment as none, and names a debt that has no name", async () => {
  client.get.mockResolvedValue(
    ok({
      debts: [{ id: "d", name: "", balance: 500, interestRate: 12, minimumPayment: 50 }],
    }),
  );
  render(<DebtStrategyScreen />);
  expect(await screen.findByText("Unnamed debt")).toBeTruthy();
  expect(screen.queryByText(/does not cover the interest/)).toBeNull();
  fireEvent.press(screen.getByText("Compare"));
  await waitFor(() =>
    expect(screen.getByText("The plans below use minimum payments only.")).toBeTruthy(),
  );
  expect(screen.queryByText(/Enter an amount/)).toBeNull();
});

describe("credit balance failures", () => {
  const store = () => useCreditBalanceStore.getState();

  it.each([
    [{ success: false, message: "Down" }, "Down", "Down", "Down"],
    [
      { success: false },
      "Failed to fetch credit balance",
      "Failed to fetch credit history",
      "Purchase failed",
    ],
  ])("gives a reason for %j", async (reply, balance, history, purchase) => {
    client.get.mockResolvedValue(reply);
    client.post.mockResolvedValue(reply);
    await store().fetchBalance();
    await store().fetchHistory();
    expect(store().error).toBe(balance);
    expect(store().historyError).toBe(history);
    expect(await store().purchasePack("starter")).toEqual({ success: false, error: purchase });
    store().clearError();
    expect(store().error).toBeNull();
  });
});
