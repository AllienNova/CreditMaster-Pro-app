import { render, screen, fireEvent } from "@testing-library/react";
import CashFlowAnalysis from "../CashFlowAnalysis";

const mockUser = { id: "user-1", email: "test@test.com" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

const dashboard = {
  monthlyIncome: 5000,
  monthlyExpenses: 3500,
  cashFlow: 1500,
  savingsRate: 30,
  monthlyTrend: [
    { month: "Jan", income: 5000, expenses: 3500 },
    { month: "Feb", income: 0, expenses: 0 },
  ],
};

function respondWith(overrides: Partial<typeof dashboard> = {}) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: { ...dashboard, ...overrides } }),
  });
}

describe("CashFlowAnalysis", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("announces that it is loading", () => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;
    render(<CashFlowAnalysis />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading your cash flow",
    );
  });

  it("shows a failed load as an error and retries", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });
    render(<CashFlowAnalysis />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your cash flow could not be loaded.",
    );

    respondWith();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Monthly Income")).toBeInTheDocument();
  });

  it("shows the averages the server returned", async () => {
    respondWith();
    render(<CashFlowAnalysis />);
    expect(await screen.findByText("$5,000")).toBeInTheDocument();
    expect(screen.getByText("$3,500")).toBeInTheDocument();
    expect(screen.getByText("30.0%")).toBeInTheDocument();
    expect(
      screen.getByText("About $1,500 a month is left after spending."),
    ).toBeInTheDocument();
  });

  it("gives no health score and labels the projection as arithmetic", async () => {
    respondWith();
    render(<CashFlowAnalysis />);
    await screen.findByText("Monthly Income");
    expect(screen.queryByText(/health score/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/This is arithmetic, not a forecast/),
    ).toBeInTheDocument();
    expect(screen.getByText("$9,000")).toBeInTheDocument();
  });

  it("names a shortfall", async () => {
    respondWith({ monthlyExpenses: 5400, cashFlow: -400, savingsRate: -8 });
    render(<CashFlowAnalysis />);
    expect(
      await screen.findByText(/You spend \$400 a month more than comes in/),
    ).toBeInTheDocument();
  });

  it("names spending that takes nearly all income", async () => {
    respondWith({ monthlyExpenses: 4900, cashFlow: 100, savingsRate: 2 });
    render(<CashFlowAnalysis />);
    expect(
      await screen.findByText(/more than 90% of what comes in/),
    ).toBeInTheDocument();
  });

  it("gives no savings rate without income", async () => {
    respondWith({ monthlyIncome: 0, cashFlow: -3500, savingsRate: 0 });
    render(<CashFlowAnalysis />);
    expect(await screen.findByText("Needs income")).toBeInTheDocument();
  });

  it("offers to connect an account when nothing is recorded", async () => {
    respondWith({ monthlyIncome: 0, monthlyExpenses: 0, cashFlow: 0 });
    render(<CashFlowAnalysis />);
    expect(
      await screen.findByRole("link", { name: "Connect an account" }),
    ).toHaveAttribute("href", "/financial/accounts");
  });

  it("uses second-level headings, below the page title", async () => {
    respondWith();
    render(<CashFlowAnalysis />);
    await screen.findByText("Monthly Income");
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(3);
    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
  });
});
