/** Goals: the user's own figures, no assumed return, and no money moved. */

import React from "react";
import { Alert, ScrollView } from "react-native";
import { router } from "expo-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type { FinancialGoal } from "../../services/api/types";

jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
let mockParams: { id?: string } = {};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
const mockApi = {
  getAll: jest.fn(),
  create: jest.fn(),
  addContribution: jest.fn(),
};
jest.mock("../../services/api", () => ({
  financialGoalsApi: {
    getAll: () => mockApi.getAll(),
    create: (...a: unknown[]) => mockApi.create(...a),
    addContribution: (...a: unknown[]) => mockApi.addContribution(...a),
  },
}));

import { useGoalStore } from "../../store/goalStore";
import GoalsScreen from "../../../app/financial/goals";
import GoalDetailScreen from "../../../app/financial/goal-detail";
import CreateGoalScreen from "../../../app/financial/create-goal";

const goal = (over: Partial<FinancialGoal> = {}): FinancialGoal => ({
  id: "g1",
  userId: "u1",
  name: "Rainy day",
  type: "emergency_fund",
  targetAmount: 1000,
  currentAmount: 400,
  monthlyContribution: 200,
  status: "active",
  ...over,
});
const goals = (...list: FinancialGoal[]) => ({
  success: true,
  data: { goals: list },
});
const refused = {
  success: false,
  error: { code: "HTTP_500", message: "boom" },
};

beforeEach(() => {
  act(() => useGoalStore.getState().resetStore());
  mockApi.getAll.mockResolvedValue(goals(goal()));
  mockParams = { id: "g1" };
});

describe("goal list", () => {
  it("shows the user's goals and opens one", async () => {
    render(<GoalsScreen />);
    fireEvent.press(await screen.findByLabelText("Rainy day, 40% saved"));
    expect(router.push).toHaveBeenCalledWith("/financial/goal-detail?id=g1");
    expect(screen.getByText("$200.00 a month")).toBeTruthy();
    expect(screen.getByText("Target: No deadline")).toBeTruthy();
  });

  it("says when no monthly amount is set, instead of $0", async () => {
    mockApi.getAll.mockResolvedValue(
      goals(
        goal({
          monthlyContribution: undefined,
          targetAmount: 0,
          type: undefined,
        }),
      ),
    );
    render(<GoalsScreen />);
    expect(await screen.findByText("No monthly amount set")).toBeTruthy();
    expect(screen.getByText("Not set")).toBeTruthy();
    expect(screen.queryByText(/NaN|Infinity/)).toBeNull();
  });

  it("filters by kind", async () => {
    mockApi.getAll.mockResolvedValue(
      goals(
        goal(),
        goal({
          id: "g2",
          name: "Card",
          type: "debt_payoff",
          targetDate: "2028-03-01",
        }),
        goal({ id: "g3", name: "Fund", type: "investment" }),
        goal({ id: "g4", name: "Bike", type: "other" }),
      ),
    );
    render(<GoalsScreen />);
    expect(await screen.findByText("4 goals")).toBeTruthy();
    fireEvent.press(screen.getByText("Debt"));
    expect(screen.getByText("1 goal")).toBeTruthy();
    expect(screen.getByText("Target: Mar 2028")).toBeTruthy();
    expect(screen.queryByText("Bike")).toBeNull();
  });

  it("offers a first goal when there are none", async () => {
    mockApi.getAll.mockResolvedValue(goals());
    render(<GoalsScreen />);
    expect(await screen.findByText("No goals yet")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Create a goal"));
    fireEvent.press(screen.getByText("Create Goal"));
    expect(router.push).toHaveBeenCalledTimes(2);
  });

  it("tells a failed read from having no goals", async () => {
    mockApi.getAll.mockResolvedValueOnce(refused);
    render(<GoalsScreen />);
    expect(
      await screen.findByText("We could not load your goals."),
    ).toBeTruthy();
    expect(screen.queryByText("No goals yet")).toBeNull();
    fireEvent.press(screen.getByText("Try Again"));
    expect(await screen.findByText("Rainy day")).toBeTruthy();
  });

  it("reads again when pulled down", async () => {
    const { UNSAFE_getAllByType } = render(<GoalsScreen />);
    await screen.findByText("Rainy day");
    await act(async () => {
      await UNSAFE_getAllByType(
        ScrollView,
      )[0].props.refreshControl.props.onRefresh();
    });
    expect(mockApi.getAll).toHaveBeenCalledTimes(2);
  });
});

describe("one goal", () => {
  it("works out the pace by division, with no return assumed", async () => {
    render(<GoalDetailScreen />);
    expect(await screen.findByText("$600.00 to go")).toBeTruthy();
    expect(screen.getByText(/rest takes about 3 months/)).toBeTruthy();
    expect(screen.getByText("No target date")).toBeTruthy();
    expect(screen.queryByText(/7%|return|portfolio|projected/i)).toBeNull();
  });

  it("shows what a target date would need", async () => {
    const year = new Date().getUTCFullYear() + 2;
    mockApi.getAll.mockResolvedValue(
      goals(goal({ targetDate: `${year}-01-15`, currentAmount: 800 })),
    );
    render(<GoalDetailScreen />);
    expect(
      await screen.findByText(/you would need to save about/),
    ).toBeTruthy();
    expect(screen.getByText(/rest takes about 1 month\./)).toBeTruthy();
  });

  it("claims no pace for a finished goal", async () => {
    mockApi.getAll.mockResolvedValue(goals(goal({ currentAmount: 1500 })));
    render(<GoalDetailScreen />);
    expect(await screen.findByText("$0.00 to go")).toBeTruthy();
    expect(screen.getByText("of $1,000.00, 150% saved")).toBeTruthy();
    expect(screen.queryByText(/rest takes/)).toBeNull();
  });

  it("does not divide by a missing target", async () => {
    mockApi.getAll.mockResolvedValue(goals(goal({ targetAmount: 0 })));
    render(<GoalDetailScreen />);
    expect(await screen.findByText("of $0.00, 0% saved")).toBeTruthy();
  });

  it("says a goal was not found, and leads back", async () => {
    mockParams = {};
    render(<GoalDetailScreen />);
    expect(await screen.findByText("Goal not found")).toBeTruthy();
    fireEvent.press(screen.getByText("See all goals"));
    expect(router.replace).toHaveBeenCalledWith("/financial/goals");
  });

  it("tells a failed read from a missing goal", async () => {
    mockApi.getAll.mockResolvedValue(refused);
    render(<GoalDetailScreen />);
    expect(
      await screen.findByText("We could not load your goal."),
    ).toBeTruthy();
    expect(screen.queryByText("Goal not found")).toBeNull();
  });

  async function record(amount: string) {
    render(<GoalDetailScreen />);
    fireEvent.changeText(
      await screen.findByLabelText("Amount you saved"),
      amount,
    );
    fireEvent.press(screen.getByText("Save"));
  }

  it("records a saving with the server's new total", async () => {
    mockApi.addContribution.mockResolvedValue({
      success: true,
      data: goal({ currentAmount: 450 }),
    });
    await record("$50");
    expect(await screen.findByText("Added $50.00 to this goal.")).toBeTruthy();
    expect(mockApi.addContribution).toHaveBeenCalledWith("g1", 50);
    expect(screen.getByText("$450.00")).toBeTruthy();
    expect(screen.getByText(/does not move any money/)).toBeTruthy();
  });

  it("refuses an unusable amount", async () => {
    await record("lots");
    expect(screen.getByText("Enter an amount above zero.")).toBeTruthy();
    expect(mockApi.addContribution).not.toHaveBeenCalled();
  });

  it("says when a saving was not recorded", async () => {
    mockApi.addContribution.mockResolvedValue(refused);
    await record("50");
    expect(
      await screen.findByText("We could not save that. Try again."),
    ).toBeTruthy();
    expect(screen.getByText("$400.00")).toBeTruthy();
  });
});

describe("new goal", () => {
  function submit(amount: string, deadline = "2999-01-01", name = "Trip") {
    render(<CreateGoalScreen />);
    fireEvent.press(screen.getByText("Vacation"));
    fireEvent.changeText(screen.getByLabelText("Goal name"), name);
    fireEvent.changeText(
      screen.getByLabelText("Target amount in dollars"),
      amount,
    );
    fireEvent.changeText(
      screen.getByLabelText("Deadline, year, month, day"),
      deadline,
    );
    // The title says the same words; the button comes last.
    fireEvent.press(screen.getAllByText("Create Goal").slice(-1)[0]);
  }

  it("saves 1,000 as a thousand, not one", async () => {
    mockApi.create.mockResolvedValue({ success: true, data: goal() });
    submit("1,000");
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(mockApi.create).toHaveBeenCalledWith({
      name: "Trip",
      targetAmount: 1000,
      type: "vacation",
      deadline: "2999-01-01",
    });
  });

  it.each([
    ["abc", "2999-01-01", "Trip", /valid target amount/],
    ["10", "", "Trip", /Deadline is required/],
    ["10", "1 May", "Trip", /Use format/],
    ["10", "2999-13-45", "Trip", /Invalid date/],
    ["10", "2001-01-01", "Trip", /must be in the future/],
    ["10", "2999-01-01", " ", /name is required/],
  ])("refuses %s by '%s' for '%s'", (amount, deadline, name, message) => {
    submit(amount, deadline, name);
    expect(screen.getByText(message)).toBeTruthy();
    expect(mockApi.create).not.toHaveBeenCalled();
  });

  it("says the account is the reason when the server refuses", async () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    mockApi.create.mockResolvedValue({
      ...refused,
      error: {
        code: "HTTP_403",
        message: "Your account does not include this.",
      },
    });
    submit("10");
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "Goal not saved",
        "Your account does not include creating goals.",
      ),
    );
  });

  it("stays on the form when the goal was not saved", async () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    mockApi.create.mockResolvedValue(refused);
    submit("10");
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "Goal not saved",
        "We could not save this goal. Try again.",
      ),
    );
    expect(router.back).not.toHaveBeenCalled();
  });
});
