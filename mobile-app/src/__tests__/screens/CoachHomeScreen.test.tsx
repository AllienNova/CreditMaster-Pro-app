/** Coach home: missing figures are named, and a failure never looks like data. */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
}));
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
let mockTools = false;
jest.mock("../../hooks/useGeminiAvailability", () => ({
  useGeminiAvailability: () => ({ tools: mockTools }),
}));
const mockGet = jest.fn();
jest.mock("../../services/coachApi", () => ({
  getCoachDashboard: () => mockGet(),
}));

import CoachDashboardScreen from "../../../app/coach/index";
import { useCoachStore } from "../../store/coachStore";

const dashboard = {
  healthScore: null,
  budgetHealth: null,
  topRecommendations: [],
  activeGoals: 0,
  goalsOnTrack: 0,
  coachMessage: "There isn't enough data to review yet.",
};

beforeEach(() => {
  jest.clearAllMocks();
  mockTools = false;
  useCoachStore.getState().resetStore();
});

it("names what is missing instead of showing zeros", async () => {
  mockGet.mockResolvedValue(dashboard);
  render(<CoachDashboardScreen />);
  expect(await screen.findByText(/Not enough data for a score/)).toBeTruthy();
  expect(screen.getByText("No budgets set yet.")).toBeTruthy();
  expect(screen.getByText("No goals in progress")).toBeTruthy();
  expect(screen.queryByText(/savings|stable|healthy|\$0/i)).toBeNull();
  expect(screen.queryByText("What to look at first")).toBeNull();
  expect(screen.queryByText("Research")).toBeNull();
});

it("shows the returned figures without a promised saving", async () => {
  mockTools = true;
  mockGet.mockResolvedValue({
    ...dashboard,
    healthScore: 71.6,
    budgetHealth: "warning",
    activeGoals: 3,
    goalsOnTrack: 2,
    nextMilestone: { name: "Halfway", goalName: "Car", targetAmount: 5000 },
    topRecommendations: [
      { id: "r1", title: "Pay the card first", description: "Interest is $400 a year.", potentialSavings: 900 },
    ],
  });
  render(<CoachDashboardScreen />);
  expect(await screen.findByText("72 out of 100")).toBeTruthy();
  expect(screen.getByText("At least one budget is over its limit.")).toBeTruthy();
  expect(screen.getByText("2 of 3 on track")).toBeTruthy();
  expect(screen.getByText("Car, $5,000")).toBeTruthy();
  expect(screen.getByText("Interest is $400 a year.")).toBeTruthy();
  expect(screen.queryByText(/900/)).toBeNull();
  for (const [name, href] of [
    [/^Recommendations/, "/coach/recommendations"],
    [/^Goals/, "/coach/goals"],
    [/^Budget/, "/coach/budget"],
    [/^Debt/, "/coach/debt-strategy"],
    [/^Research/, "/coach/voice"],
  ] as const) {
    fireEvent.press(screen.getByRole("button", { name }));
    expect(mockPush).toHaveBeenLastCalledWith(href);
  }
});

it("says a failure is a failure and loads again on retry", async () => {
  mockGet.mockRejectedValueOnce(new Error("down")).mockResolvedValue(dashboard);
  render(<CoachDashboardScreen />);
  expect(
    await screen.findByText("Your coach summary could not be loaded."),
  ).toBeTruthy();
  expect(screen.queryByText("Financial health")).toBeNull();
  fireEvent.press(screen.getByText(/Try Again/i));
  await waitFor(() => expect(screen.getByText("Financial health")).toBeTruthy());
});
