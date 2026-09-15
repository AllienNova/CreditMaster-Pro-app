import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";
import FinancialGoals from "../FinancialGoals";

jest.mock("@/hooks/useAuth", () => {
  const auth = { user: { id: "user-1", email: "test@test.com" }, loading: false };
  return { useAuth: () => auth };
});

jest.mock("../AIGoalsOptimizer", () => ({
  __esModule: true,
  default: () => <div data-testid="ai-goals-optimizer" />,
}));

const mockGoalsData = {
  data: [
    {
      id: "goal-1",
      type: "emergency_fund",
      name: "Emergency Fund",
      targetAmount: 10000,
      currentAmount: 5000,
      targetDate: "2027-01-01",
      status: "active",
      createdAt: "2026-01-01",
    },
    {
      id: "goal-2",
      type: "savings",
      name: "Vacation Fund",
      targetAmount: 3000,
      currentAmount: 3000,
      targetDate: "2026-06-01",
      status: "completed",
      createdAt: "2025-06-01",
    },
    {
      id: "goal-3",
      type: "debt_payoff",
      name: "Credit Card Payoff",
      targetAmount: 5000,
      currentAmount: 2500,
      targetDate: "2026-12-01",
      status: "active",
      createdAt: "2026-01-15",
    },
  ],
};

describe("FinancialGoals", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders loading skeleton initially", () => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;

    render(<FinancialGoals />);
    expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  it("displays goals after loading", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockGoalsData),
      }),
    ) as jest.Mock;

    render(<FinancialGoals />);

    await waitFor(() => {
      expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
    });

    expect(screen.getByText("Vacation Fund")).toBeInTheDocument();
    expect(screen.getByText("Credit Card Payoff")).toBeInTheDocument();
  });

  it("displays stats cards with correct counts", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockGoalsData),
      }),
    ) as jest.Mock;

    render(<FinancialGoals />);

    await waitFor(() => {
      expect(screen.getByText("Total Goals")).toBeInTheDocument();
    });

    expect(screen.getByText("Target Amount")).toBeInTheDocument();
    expect(screen.getByText("Current Progress")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("shows error state with Try Again button", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 500 }),
    ) as jest.Mock;

    render(<FinancialGoals />);

    await waitFor(() => {
      expect(screen.getByText("Error Loading Goals")).toBeInTheDocument();
    });

    expect(screen.getByText("Try Again")).toBeInTheDocument();
  });

  it("shows empty state when no goals exist", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: [] }),
      }),
    ) as jest.Mock;

    render(<FinancialGoals />);

    await waitFor(() => {
      expect(screen.getByText("No goals yet")).toBeInTheDocument();
    });

    expect(
      screen.getByText("Create Your First Goal"),
    ).toBeInTheDocument();
  });

  it("shows AI Goals Optimizer", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockGoalsData),
      }),
    ) as jest.Mock;

    render(<FinancialGoals />);

    await waitFor(() => {
      expect(
        screen.getByTestId("ai-goals-optimizer"),
      ).toBeInTheDocument();
    });
  });

  it("shows create goal button", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockGoalsData),
      }),
    ) as jest.Mock;

    render(<FinancialGoals />);

    await waitFor(() => {
      expect(
        screen.getByTestId("create-goal-button"),
      ).toBeInTheDocument();
    });
  });

  it("retries on Try Again click", async () => {
    let callCount = 0;
    global.fetch = jest.fn(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({ ok: false, status: 500 });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockGoalsData),
      });
    }) as jest.Mock;

    render(<FinancialGoals />);

    await waitFor(() => {
      expect(screen.getByText("Try Again")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Try Again"));

    await waitFor(() => {
      expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
    });
  });
});


describe("FinancialGoals wire-format dates", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  function respondWithDate(targetDate: string | null) {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [{ ...mockGoalsData.data[0], targetDate }],
      }),
    });
  }

  it("preserves an undated goal and shows its missing deadline honestly", async () => {
    respondWithDate(null);
    render(<FinancialGoals />);
    expect(await screen.findByText("Emergency Fund")).toBeInTheDocument();
    expect(screen.getByText("No target date")).toBeInTheDocument();
    expect(screen.getByText("50.0%")).toBeInTheDocument();
    expect(screen.queryByText("Overdue")).not.toBeInTheDocument();
  });

  it.each([
    ["2026-09-09T12:00:00.000Z", "2 days"],
    ["2026-09-07T12:00:00.001Z", "1 days"],
    ["2026-09-07T12:00:00.000Z", "Overdue"],
    ["2026-09-06T12:00:00.000Z", "Overdue"],
  ])("renders the deadline for JSON date %s", async (targetDate, expected) => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-09-07T12:00:00.000Z"));
    respondWithDate(targetDate);
    await act(async () => {
      render(<FinancialGoals />);
    });
    expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("does not label an invalid persisted deadline overdue", async () => {
    respondWithDate("invalid-date");
    render(<FinancialGoals />);
    expect(await screen.findByText("Emergency Fund")).toBeInTheDocument();
    expect(screen.getByText("No target date")).toBeInTheDocument();
    expect(screen.queryByText("Overdue")).not.toBeInTheDocument();
  });

  it.each([null, "invalid-date"])(
    "keeps deadline %s absent in both investment views",
    async (targetDate) => {
      respondWithDate(targetDate);
      render(<FinancialGoals />);
      expect(await screen.findByText("Emergency Fund")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Investment View" }));
      expect(screen.getAllByText("No target date")).toHaveLength(2);
      expect(screen.queryByText(/Invalid Date|1\/1\/1970/)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "List" }));
      expect(screen.getAllByText("No target date")).toHaveLength(2);
      expect(screen.queryByText(/Invalid Date|1\/1\/1970/)).not.toBeInTheDocument();
    },
  );

  it("preserves a valid deadline across investment grid and list views", async () => {
    const targetDate = "2027-01-01T12:00:00.000Z";
    const formatted = new Date(targetDate).toLocaleDateString();
    respondWithDate(targetDate);
    render(<FinancialGoals />);
    expect(await screen.findByText("Emergency Fund")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Investment View" }));
    expect(screen.getByText(formatted)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(screen.getByText(`Due ${formatted}`)).toBeInTheDocument();
  });

});
