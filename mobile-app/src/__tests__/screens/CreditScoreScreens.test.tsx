/**
 * Credit tab, score details, history and factors.
 *
 * These used to show 0 for a missing score, copy one set of factors under
 * every bureau, turn factor ratings into invented points, and compare the
 * person with a "national average". They now show only what the store holds.
 */

import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import CreditTab from "../../../app/(tabs)/credit";
import ScoreDetailScreen from "../../../app/credit/score-detail";
import HistoryScreen from "../../../app/credit/history";
import FactorsScreen from "../../../app/credit/factors";

// RN's RefreshControl resolves undefined under this jest setup.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

let mockStore: Record<string, unknown> = {};
jest.mock("../../store/creditStore", () => ({
  useCreditStore: () => mockStore,
}));

const pending = () => new Promise<void>(() => undefined);
const SCORES = [
  { id: "1", userId: "u", bureau: "experian", score: 712, date: "2026-12-01" },
  { id: "2", userId: "u", bureau: "equifax", score: 698, date: "" },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockStore = {
    scores: [],
    scoreHistory: null,
    factors: [],
    unavailableFactors: [],
    isLoadingScores: false,
    scoreError: null,
    historyError: null,
    factorsError: null,
    fetchScores: jest.fn().mockResolvedValue(undefined),
    fetchScoreHistory: jest.fn().mockResolvedValue(undefined),
    fetchFactors: jest.fn().mockResolvedValue(undefined),
    enableBackgroundSync: jest.fn(),
    disableBackgroundSync: jest.fn(),
  };
});

describe("credit tab", () => {
  it("lists each bureau's score with its own date", async () => {
    mockStore.scores = SCORES;
    render(<CreditTab />);
    fireEvent.press(
      await screen.findByLabelText("Experian, 712. As of Dec 1, 2026"),
    );
    expect(router.push).toHaveBeenCalledWith(
      "/credit/score-detail?bureau=experian",
    );
    expect(
      screen.getByLabelText("Equifax, 698. Date not recorded"),
    ).toBeTruthy();
  });

  it("waits for the first answer before it says there is no score", async () => {
    mockStore.fetchScores = jest.fn(pending);
    render(<CreditTab />);
    expect(screen.getByTestId("credit-loading")).toBeTruthy();
    expect(screen.queryByText("No score yet")).toBeNull();
  });

  it("says there is no score, never 0", async () => {
    render(<CreditTab />);
    fireEvent.press(await screen.findByText("See bureau connections"));
    expect(router.push).toHaveBeenCalledWith("/monitoring/bureaus");
    expect(screen.queryByText("0")).toBeNull();
  });

  it("shows a failure and tries again", async () => {
    mockStore.scoreError = "Network down";
    render(<CreditTab />);
    expect(await screen.findByText("Network down")).toBeTruthy();
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(mockStore.fetchScores).toHaveBeenCalledTimes(2));
  });

  it("opens each tool, and stops background checks on leaving", async () => {
    const { unmount } = render(<CreditTab />);
    await screen.findByText("No score yet");
    fireEvent.press(screen.getByText("Credit builder"));
    expect(router.push).toHaveBeenCalledWith("/credit-builder");
    unmount();
    expect(mockStore.disableBackgroundSync).toHaveBeenCalled();
  });
});

describe("score details", () => {
  it("opens the bureau asked for and can switch", async () => {
    mockStore.scores = SCORES;
    mockParams = { bureau: "equifax" };
    render(<ScoreDetailScreen />);
    expect(await screen.findByLabelText(/^Credit score 698/)).toBeTruthy();
    expect(screen.getByLabelText("Score date: Not recorded")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("Experian"));
    expect(screen.getByLabelText(/^Credit score 712/)).toBeTruthy();
    expect(screen.getByLabelText("Score date: Dec 1, 2026")).toBeTruthy();
  });

  it("draws no gauge without a score", async () => {
    render(<ScoreDetailScreen />);
    expect(screen.getByTestId("score-loading")).toBeTruthy();
    expect(await screen.findByText("No score yet")).toBeTruthy();
    expect(screen.queryByLabelText(/^Credit score/)).toBeNull();
    fireEvent.press(screen.getByText("See bureau connections"));
    fireEvent.press(screen.getByText("Score history"));
    fireEvent.press(screen.getByText("Credit factors"));
    fireEvent.press(screen.getByText("Credit builder"));
    expect((router.push as jest.Mock).mock.calls.flat()).toEqual([
      "/monitoring/bureaus",
      "/credit/history",
      "/credit/factors",
      "/credit-builder",
    ]);
  });

  it("shows a failure and tries again", async () => {
    mockStore.scoreError = "Network down";
    render(<ScoreDetailScreen />);
    fireEvent.press(await screen.findByText("Try again"));
    await waitFor(() => expect(mockStore.fetchScores).toHaveBeenCalledTimes(2));
  });
});

describe("score history", () => {
  const history = (points: { date: string; score: number }[]) => {
    const values = points.map((point) => point.score);
    return {
      history: points.map((point) => ({ ...point, bureau: "experian" })),
      averageScore: values.reduce((a, b) => a + b, 0) / values.length,
      highestScore: Math.max(...values),
      lowestScore: Math.min(...values),
      trend: "improving",
      periodStart: points[0].date,
      periodEnd: points[points.length - 1].date,
    };
  };

  it("names the bureau and works the figures out from the recorded scores", async () => {
    mockStore.scores = SCORES;
    mockStore.scoreHistory = history([
      { date: "2026-10-01", score: 690 },
      { date: "2026-11-01", score: 701 },
      { date: "2026-12-01", score: 712 },
    ]);
    render(<HistoryScreen />);
    expect(await screen.findByText("Experian")).toBeTruthy();
    expect(screen.getByLabelText("Latest score: 712")).toBeTruthy();
    expect(screen.getByLabelText("Change in this period: Up 22")).toBeTruthy();
    expect(screen.getByLabelText("Average: 701")).toBeTruthy();
    expect(
      screen.getByLabelText(
        "Line chart. From 690 on Oct 1, 2026 to 712 on Dec 1, 2026.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/national average|milestone/i)).toBeNull();
  });

  it.each([
    [700, "No change"],
    [650, "Down 50"],
  ])("describes a move from 700 to %i as %s", async (last, words) => {
    mockStore.scoreHistory = history([
      { date: "2026-10-01", score: 700 },
      { date: "2026-12-01", score: last },
    ]);
    render(<HistoryScreen />);
    expect(
      await screen.findByLabelText(`Change in this period: ${words}`),
    ).toBeTruthy();
  });

  it("claims no change from a single score", async () => {
    mockStore.scoreHistory = history([{ date: "2026-12-01", score: 712 }]);
    render(<HistoryScreen />);
    expect(
      await screen.findByText(/One score is recorded so far/),
    ).toBeTruthy();
    expect(screen.queryByText("Change in this period")).toBeNull();
  });

  it("asks for the period chosen", async () => {
    render(<HistoryScreen />);
    expect(mockStore.fetchScoreHistory).toHaveBeenCalledWith(6);
    fireEvent.press(screen.getByLabelText("1 year"));
    await waitFor(() =>
      expect(mockStore.fetchScoreHistory).toHaveBeenLastCalledWith(12),
    );
  });

  it("tells an empty period from having no score at all", async () => {
    const { unmount } = render(<HistoryScreen />);
    expect(screen.getByTestId("history-loading")).toBeTruthy();
    fireEvent.press(await screen.findByText("See bureau connections"));
    expect(router.push).toHaveBeenCalledWith("/monitoring/bureaus");
    unmount();

    mockStore.scores = SCORES;
    render(<HistoryScreen />);
    expect(await screen.findByText("No scores in this period")).toBeTruthy();
  });

  it("shows a failure and tries again", async () => {
    mockStore.historyError = "Network down";
    render(<HistoryScreen />);
    fireEvent.press(await screen.findByText("Try again"));
    await waitFor(() =>
      expect(mockStore.fetchScoreHistory).toHaveBeenCalledTimes(2),
    );
  });
});

describe("credit factors", () => {
  it("shows measured factors, and what each other one is waiting for", async () => {
    mockStore.factors = [
      {
        id: "credit_age",
        name: "Credit Age",
        impact: "neutral",
        category: "credit_age",
        status: "fair",
        value: "4 year average",
        description: "Your linked accounts average 4 years old.",
        recommendation: "Keep older accounts open.",
      },
      {
        id: "credit_mix",
        name: "Credit Mix",
        impact: "neutral",
        category: "credit_mix",
        description: "No accounts yet.",
      },
    ];
    mockStore.unavailableFactors = [
      {
        id: "new_credit",
        name: "New Credit",
        percentImpact: 10,
        blockedBy: "Needs a linked credit report.",
      },
    ];
    render(<FactorsScreen />);
    expect(await screen.findByLabelText("Rating: Fair")).toBeTruthy();
    expect(screen.getByLabelText("Measured: 4 year average")).toBeTruthy();
    expect(screen.getAllByText("Rating")).toHaveLength(1);
    expect(
      screen.getByLabelText("New Credit: Needs a linked credit report."),
    ).toBeTruthy();
    expect(screen.queryByText(/pts|points|\/100/i)).toBeNull();
    fireEvent.press(screen.getByText("Card use"));
    expect(router.push).toHaveBeenCalledWith("/credit-builder/utilization");
  });

  it("asks for an account when nothing is measured", async () => {
    render(<FactorsScreen />);
    expect(screen.getByTestId("factors-loading")).toBeTruthy();
    fireEvent.press(await screen.findByText("Connect an account"));
    expect(router.push).toHaveBeenCalledWith("/settings/connected-accounts");
  });

  it("shows a failure and tries again", async () => {
    mockStore.factorsError = "Network down";
    render(<FactorsScreen />);
    fireEvent.press(await screen.findByText("Try again"));
    await waitFor(() =>
      expect(mockStore.fetchFactors).toHaveBeenCalledTimes(2),
    );
  });
});
