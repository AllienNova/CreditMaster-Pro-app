import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SmartBudgetManagement from "../SmartBudgetManagement";

const mockUser = { id: "user-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser }),
}));

/** Rows as GET /api/financial/budgets returns them. */
const row = (id: string, budgetedAmount: number, spentAmount: number) => ({
  id,
  name: `Budget ${id}`,
  category: "food",
  period: "monthly",
  budgetedAmount,
  spentAmount,
});
const rows = [
  row("under", 500, 100),
  row("track", 100, 80),
  row("near", 200, 190),
  { ...row("over", 90, 130), rolloverEnabled: true, rolloverAmount: 10 },
];

let budgets: unknown;
let budgetsOk: boolean;
let adjustOk: boolean;

describe("SmartBudgetManagement", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    budgets = rows;
    budgetsOk = true;
    adjustOk = true;
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/adjust")) {
        return {
          ok: init?.method === "POST" ? adjustOk : true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: "s",
                category: "food",
                currentAmount: 90,
                suggestedAmount: 130,
                reason: "Over budget",
              },
            ],
          }),
        };
      }
      return {
        ok: budgetsOk,
        status: budgetsOk ? 200 : 500,
        json: async () => ({ data: budgets }),
      };
    }) as jest.Mock;
  });

  it("adds up the person's own budget rows, rollover included", async () => {
    render(<SmartBudgetManagement />);
    const overview = within(await screen.findByTestId("budget-overview"));
    expect(overview.getByText("$900")).toBeInTheDocument();
    expect(overview.getByText("$500")).toBeInTheDocument();
    expect(overview.getByText("$400")).toBeInTheDocument();
    expect(overview.getByText("1 of 4")).toBeInTheDocument();
  });

  it("shows an empty state for a period with no budgets", async () => {
    render(<SmartBudgetManagement />);
    fireEvent.change(await screen.findByLabelText("Budget period"), {
      target: { value: "yearly" },
    });
    expect(screen.getByText("No yearly budgets yet")).toBeInTheDocument();
    expect(screen.queryByTestId("budget-overview")).not.toBeInTheDocument();
  });

  it("applies suggestions through the adjust endpoint", async () => {
    render(<SmartBudgetManagement />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Apply all suggestions" }),
    );
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith("/api/financial/budgets/adjust", {
        method: "POST",
      }),
    );
  });

  it("reports a failed apply", async () => {
    adjustOk = false;
    render(<SmartBudgetManagement />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Apply all suggestions" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not be applied",
    );
  });

  it("shows an error and retries", async () => {
    budgetsOk = false;
    render(<SmartBudgetManagement />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your budgets could not be loaded.",
    );
    budgetsOk = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("budget-overview")).toBeInTheDocument();
  });
});
