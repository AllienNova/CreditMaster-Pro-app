/** Coach screens and the old document address: real rows, honest states. */
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
} from "@testing-library/react-native";
import { Alert } from "react-native";

type Reply = { success: boolean; data?: unknown; error?: { message: string; code: string } };

/** What the API answers, by path without its query string. */
let mockReplies: Record<string, Reply | Promise<Reply>> = {};
const mockCalls: { method: string; path: string; body?: unknown }[] = [];
let mockParams: Record<string, string> = {};
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };

jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Redirect: "Redirect",
}));
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const call = (method: string) => async (path: string, body?: unknown) => {
    mockCalls.push({ method, path, body });
    const reply = mockReplies[`${method} ${path.split("?")[0]}`];
    if (!reply) throw new Error(`Unexpected request: ${method} ${path}`);
    return reply;
  };
  const api = {
    get: call("GET"),
    post: call("POST"),
    patch: call("PATCH"),
    delete: call("DELETE"),
  };
  return { __esModule: true, api, default: api, API_BASE_URL: "https://test/api" };
});

const ok = (data: unknown): Reply => ({ success: true, data });
const failed: Reply = {
  success: false,
  error: { message: "Server error", code: "HTTP_500" },
};
const press = (name: string | RegExp) =>
  fireEvent.press(screen.getByRole("button", { name }));

let alertSpy: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockReplies = {};
  mockCalls.length = 0;
  mockParams = {};
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(() => alertSpy.mockRestore());

import BudgetScreen from "../../../app/coach/budget";
import DebtStrategyScreen from "../../../app/coach/debt-strategy";
import GoalDetailScreen from "../../../app/coach/goal-detail";
import GoalsScreen from "../../../app/coach/goals";
import RecommendationsScreen from "../../../app/coach/recommendations";
import DocumentRedirect from "../../../app/document/[id]";
import { useBudgetStore } from "../../store/budgetStore";
import { useGoalStore } from "../../store/goalStore";

const GOALS = "GET /financial/goals";
const BUDGETS = "GET /financial/budgets";
const ADJUST = "GET /financial/budgets/adjust";
const PROJECTIONS = "GET /financial/goals/optimizations";
const DEBT = "GET /financial/debt";

const goal = {
  id: "g1",
  name: "Emergency fund",
  targetAmount: 1000,
  currentAmount: 250,
  targetDate: "2027-06-30",
  status: "behind",
};

beforeEach(() => {
  useGoalStore.getState().resetStore();
  useBudgetStore.getState().resetStore();
});

describe("Goals", () => {
  it("shows a loading state, then the saved goals", async () => {
    let answer: (reply: Reply) => void = () => undefined;
    mockReplies[GOALS] = new Promise<Reply>((resolve) => {
      answer = resolve;
    });
    render(<GoalsScreen />);
    expect(screen.getByLabelText("Loading your goals")).toBeTruthy();
    await act(async () => answer(ok([goal])));
    press(/Emergency fund\. \$250 of \$1,000\. Active\. Target date Jun 30, 2027/);
    expect(mockRouter.push).toHaveBeenCalledWith("/coach/goal-detail?id=g1");
    expect(screen.getByLabelText("Emergency fund progress").props.accessibilityValue).toEqual(
      { min: 0, max: 100, now: 25 },
    );
    press("Create a goal");
    expect(mockRouter.push).toHaveBeenCalledWith("/financial/create-goal");
  });

  it("offers to create one when there are none", async () => {
    mockReplies[GOALS] = ok([]);
    render(<GoalsScreen />);
    expect(await screen.findByText("No goals yet")).toBeTruthy();
  });

  it("reports a failure and retries", async () => {
    mockReplies[GOALS] = failed;
    render(<GoalsScreen />);
    expect(await screen.findByText("Your goals could not be loaded.")).toBeTruthy();
    expect(screen.queryByText("No goals yet")).toBeNull();
    mockReplies[GOALS] = ok([{ ...goal, targetDate: undefined }]);
    press("Try Again");
    expect(await screen.findByLabelText(/No target date/)).toBeTruthy();
  });
});

describe("Goal detail", () => {
  beforeEach(() => {
    mockParams = { id: "g1" };
  });

  it("derives milestones from the saved amount only", async () => {
    mockReplies[GOALS] = ok([goal]);
    render(<GoalDetailScreen />);
    expect(await screen.findByText("25% saved")).toBeTruthy();
    expect(screen.getByText("$750 to go")).toBeTruthy();
    expect(screen.getAllByText("Reached")).toHaveLength(1);
    expect(screen.getAllByText("Not yet")).toHaveLength(3);
  });

  it("works out the pace from the amount typed in", async () => {
    mockReplies[GOALS] = ok([goal]);
    render(<GoalDetailScreen />);
    const box = await screen.findByLabelText(/you would save each month/);
    fireEvent.changeText(box, "50");
    expect(screen.getByText(/^1 year and 3 months, around/)).toBeTruthy();
    fireEvent.changeText(box, "abc");
    expect(screen.getByText(/Enter an amount above/)).toBeTruthy();
  });

  it("records an amount only when the server accepts it", async () => {
    mockReplies[GOALS] = ok([goal]);
    render(<GoalDetailScreen />);
    const box = await screen.findByLabelText("Amount saved, in dollars");

    press("Record");
    expect(await screen.findByText(/Enter an amount above/)).toBeTruthy();
    expect(mockCalls.filter(({ method }) => method === "POST")).toHaveLength(0);

    fireEvent.changeText(box, "50");
    mockReplies["POST /financial/goals/g1/contribute"] = failed;
    press("Record");
    expect(await screen.findByText(/That was not recorded/)).toBeTruthy();
    expect(screen.getByText("25% saved")).toBeTruthy();

    mockReplies["POST /financial/goals/g1/contribute"] = ok({
      ...goal,
      currentAmount: 300,
    });
    press("Record");
    expect(await screen.findByText("$50 recorded.")).toBeTruthy();
    expect(screen.getByText("30% saved")).toBeTruthy();
  });

  it("hides the calculators for a finished goal", async () => {
    mockReplies[GOALS] = ok([
      { ...goal, currentAmount: 1000, status: "completed" },
    ]);
    render(<GoalDetailScreen />);
    expect(await screen.findByText("Target reached")).toBeTruthy();
    expect(screen.queryByText("Record money you saved")).toBeNull();
    expect(screen.queryByText("How long would it take?")).toBeNull();
  });

  it("says when the goal does not exist", async () => {
    mockParams = { id: "gone" };
    mockReplies[GOALS] = ok([goal]);
    render(<GoalDetailScreen />);
    expect(await screen.findByText("Goal not found")).toBeTruthy();
    press("See your goals");
    expect(mockRouter.replace).toHaveBeenCalledWith("/coach/goals");
  });

  it("reports a failure and retries", async () => {
    mockReplies[GOALS] = failed;
    render(<GoalDetailScreen />);
    expect(await screen.findByText("Your goal could not be loaded.")).toBeTruthy();
    mockReplies[GOALS] = ok([goal]);
    press("Try Again");
    expect(await screen.findByText("25% saved")).toBeTruthy();
  });
});

describe("Budget and recommendations", () => {
  const suggestion = {
    id: "s1",
    category: "food_dining",
    currentAmount: 200,
    suggestedAmount: 250,
    confidence: 0.95,
    reason: "Consistently overspent",
  };

  it("shows stored budgets and leaves out unsupported claims", async () => {
    mockReplies[BUDGETS] = ok([
      { id: "b1", category: "food_dining", budgetedAmount: 200, spentAmount: 260 },
      { id: "b2", category: "travel", budgetedAmount: 100, spentAmount: 40 },
    ]);
    mockReplies[ADJUST] = ok([suggestion, { ...suggestion, id: "again" }]);
    render(<BudgetScreen />);
    expect(await screen.findByText("Over budget by $60")).toBeTruthy();
    expect(screen.getByText("$60 left")).toBeTruthy();
    expect(screen.getAllByText("Now $200, suggested $250")).toHaveLength(1);
    expect(screen.queryByText(/consistently|95/i)).toBeNull();
    press("Edit your budgets");
    expect(mockRouter.push).toHaveBeenCalledWith("/financial/budgets");
  });

  it("offers to create a budget when there is none", async () => {
    mockReplies[BUDGETS] = ok([]);
    mockReplies[ADJUST] = ok([]);
    render(<BudgetScreen />);
    expect(await screen.findByText("No budgets yet")).toBeTruthy();
    expect(await screen.findByText(/No suggestions right now/)).toBeTruthy();
  });

  it("reports each failed section and retries it", async () => {
    mockReplies[BUDGETS] = failed;
    mockReplies[ADJUST] = failed;
    render(<BudgetScreen />);
    expect(await screen.findByText("Your budgets could not be loaded.")).toBeTruthy();
    expect(
      await screen.findByText("Budget suggestions could not be loaded."),
    ).toBeTruthy();
    mockReplies[BUDGETS] = ok([]);
    mockReplies[ADJUST] = ok([{ ...suggestion, suggestedAmount: 120 }]);
    for (const button of screen.getAllByText("Try Again")) {
      fireEvent.press(button);
    }
    expect(await screen.findByText("No budgets yet")).toBeTruthy();
    expect(await screen.findByText(/well below this budget/)).toBeTruthy();
  });

  it("lists only goals that are behind or have no contribution", async () => {
    mockReplies[ADJUST] = ok([]);
    const base = { currentContribution: 100, requiredContribution: 150 };
    mockReplies[PROJECTIONS] = ok({
      optimizations: [
        { ...base, goalId: "a", goalName: "Car", monthsBehind: 1 },
        { ...base, goalId: "b", goalName: "Trip", monthsBehind: 0 },
        { ...base, goalId: "c", goalName: "Home", monthsBehind: null, currentContribution: null },
        { goalId: "d", goalName: "Bike", monthsBehind: 3, currentContribution: 5, requiredContribution: null },
        { goalId: "e", goalName: "Boat", monthsBehind: null, currentContribution: 0, requiredContribution: null },
      ],
    });
    render(<RecommendationsScreen />);
    await screen.findByText("Car");
    press(/^Car\. 1 month late.*\$150 a month/);
    expect(mockRouter.push).toHaveBeenCalledWith("/coach/goal-detail?id=a");
    expect(screen.getByLabelText(/^Home\. Nothing is being contributed\. \$150/)).toBeTruthy();
    expect(screen.getByLabelText("Bike. 3 months late at the current contribution.")).toBeTruthy();
    expect(screen.getByLabelText("Boat. Nothing is being contributed.")).toBeTruthy();
    expect(screen.queryByText("Trip")).toBeNull();
    press("Edit your budgets");
    press("See all your goals");
    expect(mockRouter.push).toHaveBeenLastCalledWith("/coach/goals");
  });

  it("tells no goals, goals on track and a failure apart", async () => {
    mockReplies[ADJUST] = ok([]);
    mockReplies[PROJECTIONS] = failed;
    render(<RecommendationsScreen />);
    expect(
      await screen.findByText("Your goal projections could not be loaded."),
    ).toBeTruthy();
    mockReplies[PROJECTIONS] = ok({ optimizations: [] });
    press("Try Again");
    expect(await screen.findByText(/No goals in progress/)).toBeTruthy();
    mockReplies[PROJECTIONS] = ok({
      optimizations: [
        { goalId: "b", goalName: "Trip", monthsBehind: 0, currentContribution: 9, requiredContribution: 9 },
      ],
    });
    await act(async () => {
      screen.UNSAFE_getByType("RCTScrollView" as never).props.refreshControl.props.onRefresh();
    });
    expect(await screen.findByText("No goal is behind its date.")).toBeTruthy();
  });
});

describe("Debt strategy", () => {
  const plan = (over = {}) => ({
    totalInterestPaid: 900,
    totalMonths: 24,
    interestSaved: 100,
    monthsSaved: 2,
    ...over,
  });
  const payload = (over = {}) =>
    ok({
      overview: { totalDebt: 5000, totalMinimumPayments: 150 },
      debts: [
        { id: "d1", name: "Card", balance: 5000, interestRate: 24, minimumPayment: 90 },
      ],
      comparison: { avalanche: plan(), snowball: plan({ totalMonths: 360 }) },
      ...over,
    });

  it("never gives the 30-year cut-off as a payoff date", async () => {
    mockReplies[DEBT] = payload();
    render(<DebtStrategyScreen />);
    expect(await screen.findByText(/in 2 years$/)).toBeTruthy();
    expect(screen.getByText(/Over 30 years/)).toBeTruthy();
    // $5,000 at 24% is $100 a month in interest, more than the $90 minimum.
    expect(screen.getByText(/does not cover the interest/)).toBeTruthy();
  });

  it("asks the server again for an extra payment", async () => {
    mockReplies[DEBT] = payload();
    render(<DebtStrategyScreen />);
    const box = await screen.findByLabelText(/Extra you could pay/);
    fireEvent.changeText(box, "lots");
    press("Compare");
    expect(screen.getByText(/Enter an amount such as 100/)).toBeTruthy();
    fireEvent.changeText(box, "100");
    press("Compare");
    expect(await screen.findByText(/include \$100 extra a month/)).toBeTruthy();
    expect(mockCalls[mockCalls.length - 1].path).toContain("extraPayment=100");
  });

  it("covers no debts, no comparison and a failure", async () => {
    mockReplies[DEBT] = failed;
    render(<DebtStrategyScreen />);
    expect(screen.getByLabelText("Loading your debts")).toBeTruthy();
    expect(await screen.findByText("Your debts could not be loaded.")).toBeTruthy();
    mockReplies[DEBT] = payload({ comparison: undefined });
    press("Try Again");
    expect(await screen.findByText(/could not be compared/)).toBeTruthy();
    screen.unmount();
    mockReplies[DEBT] = ok({ debts: [] });
    render(<DebtStrategyScreen />);
    expect(await screen.findByText("No debts added yet")).toBeTruthy();
  });
});

describe("Old document address", () => {
  it.each([
    [{ id: "a b" }, "/documents/a%20b"],
    [{}, "/documents"],
  ])("redirects %p to the real screen", (params, href) => {
    mockParams = params as Record<string, string>;
    render(<DocumentRedirect />);
    expect(screen.UNSAFE_getByType("Redirect" as never).props.href).toBe(href);
  });
});
