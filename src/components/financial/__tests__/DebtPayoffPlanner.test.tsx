/**
 * The fixture is built by the same service the route uses, so it cannot drift
 * from the real response. The earlier fixture hand-wrote a `timeline` the
 * strategy endpoint never returned, which hid a crash on every real answer.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import DebtPayoffPlanner from "../DebtPayoffPlanner";
import { debtPayoffService } from "@/lib/financial/debt-payoff-service";
import type { Debt } from "@/lib/financial/types/debt-payoff.types";

const mockUser = { id: "user-1", email: "test@test.com" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));
jest.mock("@/components/charts/AreaChart", () => ({
  __esModule: true,
  default: () => <div data-testid="area-chart" />,
}));

function debt(over: Partial<Debt>): Debt {
  return {
    id: "d1",
    userId: "user-1",
    name: "Store card",
    type: "credit_card",
    balance: 5000,
    originalBalance: 8000,
    interestRate: 22.99,
    minimumPayment: 250,
    isActive: true,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    ...over,
  };
}
const TWO_DEBTS = [
  debt({}),
  debt({
    id: "d2",
    name: "Tuition",
    type: "student_loan",
    balance: 2000,
    originalBalance: 0,
    interestRate: 5.5,
    minimumPayment: 100,
  }),
];

function answer(debts: Debt[]) {
  const overview = debtPayoffService.calculateOverview(debts, 500);
  const currentPlan = debtPayoffService.calculatePayoffPlan(
    debts,
    "avalanche",
    0,
  );
  const data = {
    overview,
    debts,
    currentPlan,
    comparison: debtPayoffService.compareStrategies(debts, 0),
    milestones: debtPayoffService.generateMilestones(currentPlan, debts),
    insights: debtPayoffService.generateInsights(overview, currentPlan),
  };
  return { ok: true, json: async () => JSON.parse(JSON.stringify({ data })) };
}

function respondWith(debts: Debt[]) {
  global.fetch = jest.fn().mockResolvedValue(answer(debts));
}

describe("DebtPayoffPlanner", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("announces that it is loading", () => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;
    render(<DebtPayoffPlanner />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your debts");
  });

  it("shows a failed load as an error, not as having no debt", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });
    render(<DebtPayoffPlanner />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your debts could not be loaded.",
    );
    expect(screen.queryByText("No debts added yet")).not.toBeInTheDocument();

    respondWith(TWO_DEBTS);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Total Debt")).toBeInTheDocument();
  });

  it("shows totals from the entered debts and says how they are worked out", async () => {
    respondWith(TWO_DEBTS);
    render(<DebtPayoffPlanner />);
    expect(await screen.findByText("$7,000")).toBeInTheDocument();
    expect(screen.getByText("$350")).toBeInTheDocument();
    expect(
      screen.getByText(/calculated from the balances, rates and minimum/),
    ).toBeInTheDocument();
  });

  it("hides the debt-to-income warning, which uses an assumed income", async () => {
    respondWith(TWO_DEBTS);
    render(<DebtPayoffPlanner />);
    expect(await screen.findByText("High Interest Alert")).toBeInTheDocument();
    expect(screen.queryByText(/Debt-to-Income/)).not.toBeInTheDocument();
  });

  it("does not give a payoff date when payments never clear the debt", async () => {
    respondWith([debt({ minimumPayment: 50 })]);
    render(<DebtPayoffPlanner />);
    expect(await screen.findByText("Over 30 years")).toBeInTheDocument();
    expect(screen.getByText("Not available")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Timeline"));
    expect(screen.getByText(/No debt is paid off within/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Milestones"));
    expect(screen.getByText(/Try a higher extra payment/)).toBeInTheDocument();
  });

  it("lists debts, and progress only when a starting balance is known", async () => {
    respondWith(TWO_DEBTS);
    render(<DebtPayoffPlanner />);
    fireEvent.click(await screen.findByText("My Debts"));
    expect(screen.getByText("Store card")).toBeInTheDocument();
    expect(screen.getByText("Tuition")).toBeInTheDocument();
    expect(screen.getAllByText(/of the starting balance/)).toHaveLength(1);
    expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });

  it("asks for the chosen strategy", async () => {
    respondWith(TWO_DEBTS);
    render(<DebtPayoffPlanner />);
    fireEvent.click(await screen.findByText("Strategies"));
    fireEvent.click(screen.getByRole("button", { name: /Snowball/ }));
    await waitFor(() =>
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("strategy=snowball"),
      ),
    );
    expect(screen.getByRole("button", { name: /Snowball/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("recalculates once the extra payment settles", async () => {
    respondWith(TWO_DEBTS);
    render(<DebtPayoffPlanner />);
    fireEvent.change(await screen.findByLabelText("Extra Monthly Payment"), {
      target: { value: "200" },
    });
    await waitFor(() =>
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("extraPayment=200"),
      ),
    );
    expect(await screen.findByText("Includes $200 extra")).toBeInTheDocument();
  });

  it("shows payoff order and milestones", async () => {
    respondWith(TWO_DEBTS);
    render(<DebtPayoffPlanner />);
    fireEvent.click(await screen.findByText("Timeline"));
    expect(screen.getByText("Payoff Order (Avalanche)")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Milestones"));
    expect(screen.getByText("50% of debt paid off")).toBeInTheDocument();
  });

  describe("adding a debt", () => {
    async function openAndFill() {
      respondWith([]);
      render(<DebtPayoffPlanner />);
      fireEvent.click(await screen.findByRole("button", { name: "Add debt" }));
      const values: Record<string, string> = {
        Name: "Store card",
        "Balance owed ($)": "900",
        "Interest rate (APR %)": "19.5",
        "Minimum monthly payment ($)": "45",
      };
      Object.entries(values).forEach(([label, value]) =>
        fireEvent.change(screen.getByLabelText(label), { target: { value } }),
      );
    }

    it("saves what was typed and reloads", async () => {
      await openAndFill();
      respondWith([debt({ balance: 900 })]);
      fireEvent.click(screen.getByRole("button", { name: "Save debt" }));
      expect(await screen.findByText("Total Debt")).toBeInTheDocument();
      const post = (global.fetch as jest.Mock).mock.calls.find(
        ([, init]) => init?.method === "POST",
      );
      expect(JSON.parse(post[1].body)).toEqual({
        name: "Store card",
        type: "credit_card",
        balance: 900,
        interestRate: 19.5,
        minimumPayment: 45,
      });
    });

    it("keeps the form open and says so when saving fails", async () => {
      await openAndFill();
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });
      fireEvent.click(screen.getByRole("button", { name: "Save debt" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "The debt could not be saved.",
      );
      expect(screen.getByLabelText("Name")).toHaveValue("Store card");
    });

    it("can be cancelled", async () => {
      await openAndFill();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByText("No debts added yet")).toBeInTheDocument();
    });
  });
});
