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
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Your goals could not be loaded.",
      );
    });

    expect(screen.getByText("Try again")).toBeInTheDocument();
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
      expect(screen.getByText("Try again")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Try again"));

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


  it("makes no on-track or projected-value claim", async () => {
    respondWithDate("2030-01-01");
    render(<FinancialGoals />);
    expect(await screen.findByText("Emergency Fund")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /investment view/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/on track|projected/i)).not.toBeInTheDocument();
  });

  it("shows 0% rather than NaN for a goal with no target amount", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          { ...mockGoalsData.data[0], targetAmount: 0, currentAmount: 0 },
        ],
      }),
    });
    render(<FinancialGoals />);
    expect(await screen.findByText("0.0%")).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });
});

describe("creating a goal", () => {
  async function openAndFill() {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => mockGoalsData,
    });
    render(<FinancialGoals />);
    fireEvent.click(await screen.findByTestId("create-goal-button"));
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type("Goal Type", "investment");
    type("Goal Name", "House");
    type("Target Amount", "20000");
    type("Current Amount", "150");
    type("Target Date", "2031-05-01");
  }

  it("sends what was typed and closes the dialog", async () => {
    await openAndFill();
    fireEvent.click(screen.getByTestId("save-goal-button"));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    const post = (global.fetch as jest.Mock).mock.calls.find(
      ([, init]) => init?.method === "POST",
    );
    expect(JSON.parse(post[1].body)).toEqual({
      type: "investment",
      name: "House",
      targetAmount: 20000,
      currentAmount: 150,
      targetDate: "2031-05-01T00:00:00.000Z",
    });
  });

  it("says the account is the reason when the server refuses", async () => {
    await openAndFill();
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 403 });
    fireEvent.click(screen.getByTestId("save-goal-button"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Your account does not include creating goals.",
    );
    expect(alert).not.toHaveTextContent("target date");
  });

  it("keeps the dialog open and explains a failure", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await openAndFill();
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 400 });
    fireEvent.click(screen.getByTestId("save-goal-button"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The goal could not be created.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

