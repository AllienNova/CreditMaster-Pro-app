/** Vitality, tracked subscriptions, progress, money tools and small link pages. */

import React from "react";
import { ScrollView } from "react-native";
import { router } from "expo-router";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
const mockVitality = jest.fn();
const mockSubscriptions = jest.fn();
const mockBudgets = jest.fn();
jest.mock("../../services/api/financial", () => ({
  vitalityApi: { get: () => mockVitality() },
  subscriptionTrackerApi: { getAll: () => mockSubscriptions() },
  budgetApi: { getBudgetSummary: () => mockBudgets() },
}));
let mockGame: Record<string, unknown>;
jest.mock("../../store/gamificationStore", () => ({
  useGamificationStore: () => mockGame,
}));

import VitalityScreen from "../../../app/dashboard/vitality";
import SubscriptionsScreen from "../../../app/dashboard/subscriptions";
import ProgressScreen from "../../../app/dashboard/progress";
import MoneyToolsScreen from "../../../app/financial-intelligence/index";
import WeeklySummaryScreen from "../../../app/insights/weekly-summary";
import AnalyticsHub from "../../../app/analytics/index";

const ok = (data: unknown) => ({ success: true, data });
const vitality = (over: Record<string, unknown> = {}) =>
  ok({ score: 64, trend: "improving", insights: [], predictions: [], ...over });
const budgets = (over: Record<string, unknown> = {}) =>
  ok({ totalBudgeted: 900, totalSpent: 400, totalRemaining: 500, ...over });
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString();
const sub = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  name: "News",
  amount: 12,
  frequency: "monthly",
  category: "digital_media",
  status: "active",
  annualCost: 144,
  nextBillingDate: null,
  ...over,
});

beforeEach(() => {
  mockVitality.mockResolvedValue(vitality());
  mockSubscriptions.mockResolvedValue(ok([sub()]));
  mockBudgets.mockResolvedValue(budgets());
});

async function pull(tree: ReturnType<typeof render>) {
  await act(async () => {
    await tree
      .UNSAFE_getAllByType(ScrollView)[0]
      .props.refreshControl.props.onRefresh();
  });
}

describe("vitality", () => {
  it("shows the server's score and insights with no promised points", async () => {
    mockVitality.mockResolvedValue(
      vitality({
        insights: [
          {
            id: "i1",
            title: "Dining is up",
            description: "Compared with June.",
          },
        ],
        predictions: [
          { metric: "Spending", currentValue: 1200, trend: "down" },
        ],
      }),
    );
    const tree = render(<VitalityScreen />);
    expect(await screen.findByText("64/100")).toBeTruthy();
    expect(screen.getByText("Dining is up")).toBeTruthy();
    expect(screen.getByText("Now: $1,200.00. Lower than now.")).toBeTruthy();
    expect(screen.queryByText(/\+\d|points/)).toBeNull();
    await pull(tree);
    expect(mockVitality).toHaveBeenCalledTimes(2);
  });

  it("says an unknown score is unknown, never zero", async () => {
    mockVitality.mockResolvedValue(vitality({ score: null, trend: "stable" }));
    render(<VitalityScreen />);
    fireEvent.press(await screen.findByText("Link an account"));
    expect(router.push).toHaveBeenCalledWith("/financial/accounts");
    expect(screen.queryByText(/\/100/)).toBeNull();
  });

  it.each([
    ["improving", "Up over the last two weeks"],
    ["declining", "Down over the last two weeks"],
  ])("says which way an %s score moved", async (trend, words) => {
    mockVitality.mockResolvedValue(vitality({ trend }));
    render(<VitalityScreen />);
    expect(await screen.findByText(words)).toBeTruthy();
  });

  it("claims no direction for a steady score", async () => {
    mockVitality.mockResolvedValue(vitality({ trend: "stable" }));
    render(<VitalityScreen />);
    expect(await screen.findByText("64/100")).toBeTruthy();
    expect(screen.queryByText(/last two weeks/)).toBeNull();
  });

  it.each([
    ["refused", () => mockVitality.mockResolvedValueOnce({ success: false })],
    ["lost", () => mockVitality.mockRejectedValueOnce(new Error("offline"))],
  ])("shows an error with a retry when %s", async (_name, fail) => {
    fail();
    render(<VitalityScreen />);
    expect(await screen.findByTestId("vitality-error")).toBeTruthy();
    fireEvent.press(screen.getByText("Try Again"));
    expect(await screen.findByText("64/100")).toBeTruthy();
  });
});

describe("tracked subscriptions", () => {
  it("adds up only the active rows it shows", async () => {
    mockSubscriptions.mockResolvedValue(
      ok([
        sub({ nextBillingDate: day(1.5) }),
        sub({
          id: "s2",
          name: "Gym",
          status: "cancelled",
          annualCost: 600,
          nextBillingDate: day(3),
        }),
        sub({
          id: "s3",
          name: "Late",
          annualCost: 0,
          nextBillingDate: day(-3),
        }),
        sub({
          id: "s4",
          name: "Soon",
          annualCost: 0,
          nextBillingDate: day(0.5),
        }),
      ]),
    );
    const tree = render(<SubscriptionsScreen />);
    expect(await screen.findByLabelText("Per year: $144.00")).toBeTruthy();
    expect(screen.getByLabelText("Per month: $12.00")).toBeTruthy();
    expect(screen.getByLabelText("Active: 3")).toBeTruthy();
    expect(screen.getByText("Next charge in 2 days")).toBeTruthy();
    expect(screen.getByText("Next charge in 1 day")).toBeTruthy();
    expect(screen.getAllByText(/^Next charge/)).toHaveLength(2);
    expect(screen.queryByText("Netflix")).toBeNull();
    fireEvent.press(screen.getByText("Open the subscription tracker"));
    expect(router.push).toHaveBeenCalledWith("/budgeting/subscriptions");
    await pull(tree);
    expect(mockSubscriptions).toHaveBeenCalledTimes(2);
  });

  it("shows an empty state with a way on", async () => {
    mockSubscriptions.mockResolvedValue(ok([]));
    render(<SubscriptionsScreen />);
    expect(
      await screen.findByTestId("dashboard-subscriptions-empty"),
    ).toBeTruthy();
    fireEvent.press(screen.getByText("Open the subscription tracker"));
    expect(router.push).toHaveBeenCalledWith("/budgeting/subscriptions");
  });

  it.each([
    [
      "refused",
      () => mockSubscriptions.mockResolvedValueOnce({ success: false }),
    ],
    [
      "lost",
      () => mockSubscriptions.mockRejectedValueOnce(new Error("offline")),
    ],
  ])("shows an error, not an empty list, when %s", async (_name, fail) => {
    fail();
    render(<SubscriptionsScreen />);
    expect(
      await screen.findByTestId("dashboard-subscriptions-error"),
    ).toBeTruthy();
    fireEvent.press(screen.getByText("Try Again"));
    expect(await screen.findByText("News")).toBeTruthy();
  });
});

describe("progress", () => {
  const badge = (id: string) => ({
    id,
    name: `Badge ${id}`,
    description: "d",
    icon: "i",
    xpReward: 50,
  });
  beforeEach(() => {
    mockGame = {
      earnedBadges: [],
      lockedBadges: [],
      inProgressBadges: [],
      progress: null,
      isLoadingBadges: false,
      isLoadingProgress: false,
      badgesError: null,
      progressError: null,
      fetchBadges: jest.fn().mockResolvedValue(undefined),
      fetchProgress: jest.fn().mockResolvedValue(undefined),
    };
  });

  it("counts only badges that were earned", () => {
    Object.assign(mockGame, {
      earnedBadges: [{ id: "e1", badge: badge("one") }],
      lockedBadges: [badge("two")],
      inProgressBadges: [{ id: "p1", badgeId: "three" }],
      progress: { xp: { totalEarned: 1200 } },
    });
    render(<ProgressScreen />);
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(screen.getByText("1,200")).toBeTruthy();
    expect(screen.getByText("50 points")).toBeTruthy();
    expect(screen.queryByText("Dispute Master")).toBeNull();
  });

  it("shows nothing earned to a new user", () => {
    render(<ProgressScreen />);
    expect(screen.getByText("No badges earned yet.")).toBeTruthy();
    expect(screen.getByText("0 of 0")).toBeTruthy();
  });

  it("shows loading and error as themselves", () => {
    mockGame.isLoadingBadges = true;
    const { rerender } = render(<ProgressScreen />);
    expect(screen.queryByText("No badges earned yet.")).toBeNull();
    Object.assign(mockGame, { isLoadingBadges: false, progressError: "boom" });
    rerender(<ProgressScreen />);
    expect(screen.getByText("We could not load your progress.")).toBeTruthy();
    fireEvent.press(screen.getByText("Try Again"));
    expect(mockGame.fetchBadges).toHaveBeenCalledTimes(2);
  });
});

describe("money tools", () => {
  it("shows the score and this month's budgets, each opening its screen", async () => {
    render(<MoneyToolsScreen />);
    fireEvent.press(
      await screen.findByLabelText("Score 64 out of 100. See details"),
    );
    expect(router.push).toHaveBeenCalledWith("/dashboard/vitality");
    expect(screen.getByText("$400 of $900")).toBeTruthy();
    expect(screen.getByText("$500 left")).toBeTruthy();
    fireEvent.press(screen.getByLabelText(/^Goals\./));
    expect(router.push).toHaveBeenCalledWith("/financial/goals");
  });

  it("says over, not left, past the limit", async () => {
    mockBudgets.mockResolvedValue(
      budgets({ totalSpent: 950, totalRemaining: -50 }),
    );
    render(<MoneyToolsScreen />);
    expect(await screen.findByText("$50 over")).toBeTruthy();
  });

  it("offers a next step where there is no data", async () => {
    mockVitality.mockResolvedValue(vitality({ score: null }));
    mockBudgets.mockResolvedValue(budgets({ totalBudgeted: 0 }));
    render(<MoneyToolsScreen />);
    fireEvent.press(await screen.findByText("Link an account"));
    fireEvent.press(await screen.findByText("Set a budget"));
    expect(router.push).toHaveBeenCalledWith("/financial/accounts");
    expect(router.push).toHaveBeenCalledWith("/budgeting");
  });

  it("one failed read does not hide the other", async () => {
    mockVitality.mockRejectedValueOnce(new Error("offline"));
    render(<MoneyToolsScreen />);
    expect(
      await screen.findByText("We could not load your score."),
    ).toBeTruthy();
    expect(screen.getByText("$400 of $900")).toBeTruthy();
    fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByText("64/100")).toBeTruthy();
  });
});

it("the weekly summary says it is not available and links to real figures", () => {
  render(<WeeklySummaryScreen />);
  expect(
    screen.getByText("Weekly summaries are not available yet"),
  ).toBeTruthy();
  expect(screen.queryByText(/\$|%/)).toBeNull();
  screen.getAllByRole("link").forEach((link) => fireEvent.press(link));
  expect((router.push as jest.Mock).mock.calls.flat()).toEqual([
    "/insights/spending",
    "/budgeting/bills",
    "/dashboard/monitoring",
  ]);
});

it("the analytics hub states no figures of its own", () => {
  render(<AnalyticsHub />);
  expect(screen.queryByText(/\d/)).toBeNull();
  fireEvent.press(screen.getByText("Reports"));
  expect(router.push).toHaveBeenCalledWith("/financial/reports");
});
