import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AIBudgetOptimizer from "../AIBudgetOptimizer";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));

const mockToast = { error: jest.fn(), success: jest.fn() };
jest.mock("@/components/ui/Toast", () => ({ useToast: () => mockToast }));

const SUGGESTIONS = [
  {
    id: "rec-1",
    category: "food_dining",
    currentAmount: 500,
    suggestedAmount: 650,
    reason: "Spending has been above this budget.",
    impact: "medium",
  },
  {
    id: "rec-2",
    currentAmount: 200,
    suggestedAmount: 150,
    reason: "This budget looks high.",
    impact: "low",
  },
];

function answer(data: unknown, status = 200) {
  server.use(
    rest.get(
      "http://localhost/api/financial/budgets/recommendations",
      (_req, res, ctx) => res(ctx.status(status), ctx.json({ data })),
    ),
  );
}

function answerApply(status: number, onBody?: (body: unknown) => void) {
  server.use(
    rest.post(
      "http://localhost/api/financial/budgets/apply-recommendation",
      async (req, res, ctx) => {
        onBody?.(await req.json());
        return res(ctx.status(status), ctx.json({}));
      },
    ),
  );
}

describe("AIBudgetOptimizer", () => {
  it("shows the server's suggestions with no score, confidence or prediction", async () => {
    answer(SUGGESTIONS);
    render(<AIBudgetOptimizer />);

    expect(await screen.findByText("food dining")).toBeInTheDocument();
    expect(screen.getByText(/Now \$500, suggested \$650/)).toBeInTheDocument();
    expect(screen.queryByText(/confidence|\/100|sav/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Transportation")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Apply" })).toHaveLength(1);
  });

  it("applies a suggestion", async () => {
    const body = jest.fn();
    answer(SUGGESTIONS);
    answerApply(200, body);
    render(<AIBudgetOptimizer />);

    fireEvent.click(await screen.findByRole("button", { name: "Apply" }));

    await waitFor(() => expect(mockToast.success).toHaveBeenCalled());
    expect(body).toHaveBeenCalledWith({ category: "food_dining", amount: 650 });
  });

  it("says the budget was not changed when applying fails", async () => {
    answer(SUGGESTIONS);
    answerApply(500);
    render(<AIBudgetOptimizer />);

    fireEvent.click(await screen.findByRole("button", { name: "Apply" }));

    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith(
        "Budget not changed",
        "Please try again",
      ),
    );
  });

  it("shows an empty state", async () => {
    answer([]);
    render(<AIBudgetOptimizer />);

    expect(await screen.findByText("No budget suggestions")).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    answer(null, 500);
    render(<AIBudgetOptimizer />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    answer(SUGGESTIONS);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("food dining")).toBeInTheDocument();
  });
});
