/** The money tab, the bill tracker, and the form that adds a budget. */

import React from "react";
import { ScrollView } from "react-native";
import { router } from "expo-router";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
let mockDash: Record<string, unknown>;
let mockAccounts: Record<string, unknown>;
let mockBudget: {
  createBudget: jest.Mock;
  isCreating: boolean;
  error: string | null;
};
jest.mock("../../store/dashboardStore", () => ({
  useDashboardStore: () => mockDash,
}));
jest.mock("../../store/accountStore", () => ({
  useAccountStore: () => mockAccounts,
}));
jest.mock("../../store/budgetStore", () => ({
  useBudgetStore: Object.assign(() => mockBudget, {
    getState: () => mockBudget,
  }),
}));
const mockGetBills = jest.fn();
jest.mock("../../services/api/financial", () => ({
  ...jest.requireActual("../../services/api/financial"),
  billsApi: { getBills: () => mockGetBills() },
}));

import FinancialTab from "../../../app/(tabs)/financial";
import BillTracker from "../../../app/budgeting/bills";
import { BudgetForm } from "../../components/financial/BudgetForm";

beforeEach(() => {
  mockDash = {
    dashboard: null,
    fetchDashboard: jest.fn(),
    isLoadingDashboard: false,
    error: null,
  };
  mockAccounts = {
    accounts: [{}, {}],
    fetchAccounts: jest.fn(),
    isLoadingAccounts: false,
    error: null,
  };
  mockBudget = {
    createBudget: jest.fn().mockResolvedValue(true),
    isCreating: false,
    error: null,
  };
});

describe("money tab", () => {
  const totals = {
    netWorth: 1500,
    totalAssets: 2500,
    totalLiabilities: 1000,
    monthlyIncome: 3000,
    monthlyExpenses: 2100,
  };

  it("shows the server's totals", async () => {
    mockDash.dashboard = totals;
    const tree = render(<FinancialTab />);
    for (const text of [
      "$1,500",
      "$2,500",
      "$1,000",
      "$3,000",
      "$2,100",
      "2 connected",
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    await act(async () => {
      await tree
        .UNSAFE_getAllByType(ScrollView)[0]
        .props.refreshControl.props.onRefresh();
    });
    expect(mockDash.fetchDashboard).toHaveBeenCalledTimes(2);
    fireEvent.press(screen.getByLabelText("Link an account"));
    fireEvent.press(screen.getByText("Goals"));
    expect(router.push).toHaveBeenCalledWith("/financial/goals");
  });

  it("shows no $0 while loading", () => {
    mockDash.isLoadingDashboard = true;
    mockAccounts.isLoadingAccounts = true;
    render(<FinancialTab />);
    expect(screen.getByText("Loading your totals...")).toBeTruthy();
    expect(screen.queryByText(/\$|connected/)).toBeNull();
  });

  it("shows an error with a retry, and no $0", () => {
    mockDash.error = "boom";
    mockAccounts.error = "boom";
    render(<FinancialTab />);
    expect(screen.getByText("We could not load your totals.")).toBeTruthy();
    expect(screen.queryByText(/\$|connected/)).toBeNull();
    fireEvent.press(screen.getByText("Try again"));
    expect(mockDash.fetchDashboard).toHaveBeenCalledTimes(2);
  });

  it("labels totals that could not be refreshed", () => {
    Object.assign(mockDash, { dashboard: totals, error: "boom" });
    render(<FinancialTab />);
    expect(screen.getByText(/last ones we loaded/)).toBeTruthy();
    expect(screen.getByText("$1,500")).toBeTruthy();
  });
});

describe("bill tracker", () => {
  const bill = (over: Record<string, unknown>) => ({
    id: "b1",
    merchant: "Power Co",
    amount: 90,
    dueDate: "2026-09-04",
    category: "utilities",
    isAutoPay: true,
    frequency: "monthly",
    ...over,
  });

  it("brings bills to a month, and counts the ones it cannot", async () => {
    mockGetBills.mockResolvedValue({
      success: true,
      data: {
        bills: [
          bill({}),
          bill({
            id: "b2",
            merchant: "Insurer",
            amount: 1200,
            frequency: "yearly",
            isAutoPay: false,
          }),
          bill({
            id: "b3",
            merchant: "Odd",
            amount: 40,
            frequency: "sometimes",
            dueDate: "",
          }),
        ],
      },
    });
    render(<BillTracker />);
    expect(await screen.findByText("$190")).toBeTruthy();
    expect(screen.getByText(/unknown schedule/)).toBeTruthy();
    expect(screen.getAllByText("Utilities, Due Sep 4, 2026")).toHaveLength(2);
    expect(screen.queryByText("Rent")).toBeNull();
    expect(screen.queryByText(/paid|overdue/i)).toBeNull();
  });

  it("tells none found from a failed read", async () => {
    mockGetBills.mockResolvedValueOnce({ success: false });
    mockGetBills.mockResolvedValueOnce({ success: true, data: { bills: [] } });
    render(<BillTracker />);
    expect(
      await screen.findByText("We could not load your bills."),
    ).toBeTruthy();
    expect(screen.queryByText(/No bills found/)).toBeNull();
    fireEvent.press(screen.getByText("Try again"));
    fireEvent.press(await screen.findByText("Link an account"));
    expect(router.push).toHaveBeenCalledWith("/financial/accounts");
  });
});

describe("budget form", () => {
  const onSaved = jest.fn();
  const save = () => fireEvent.press(screen.getByText("Save budget"));

  it("asks for a category and a limit before sending anything", () => {
    render(<BudgetForm onSaved={onSaved} />);
    save();
    expect(screen.getByText("Choose a category.")).toBeTruthy();
    fireEvent.press(screen.getByText("Dining out"));
    fireEvent.changeText(screen.getByLabelText("Monthly limit"), "0");
    save();
    expect(screen.getByText("Enter a limit above zero.")).toBeTruthy();
    expect(mockBudget.createBudget).not.toHaveBeenCalled();
  });

  async function submit() {
    render(<BudgetForm onSaved={onSaved} />);
    fireEvent.press(screen.getByText("Dining out"));
    fireEvent.changeText(screen.getByLabelText("Monthly limit"), "$1,250");
    await act(async () => save());
  }

  it("saves a monthly limit and says so", async () => {
    await submit();
    expect(mockBudget.createBudget).toHaveBeenCalledWith({
      category: "dining_out",
      limit: 1250,
      period: "monthly",
    });
    expect(screen.getByText("Dining out budget saved.")).toBeTruthy();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("says the account is the reason when the server refuses", async () => {
    mockBudget.createBudget.mockResolvedValue(false);
    mockBudget.error = "Your account does not include this.";
    await submit();
    expect(
      screen.getByText("Your account does not include creating budgets."),
    ).toBeTruthy();
  });

  it("keeps the entry when it was not saved", async () => {
    mockBudget.createBudget.mockResolvedValue(false);
    await submit();
    expect(
      screen.getByText("We could not save this budget. Try again."),
    ).toBeTruthy();
    expect(screen.getByDisplayValue("$1,250")).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("cannot be sent twice", () => {
    mockBudget.isCreating = true;
    render(<BudgetForm onSaved={onSaved} />);
    expect(screen.getByText("Saving...")).toBeTruthy();
    fireEvent.press(screen.getByText("Saving..."));
    expect(screen.queryByText("Choose a category.")).toBeNull();
  });
});
