import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import SavingsTracker from "../SavingsTracker";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));

const DASHBOARD = {
  accounts: [
    {
      id: "a1",
      accountName: "Rainy day",
      institutionName: "First Bank",
      accountType: "depository",
      mask: "1234",
      currentBalance: 15000,
    },
    {
      id: "a2",
      accountName: "Brokerage",
      institutionName: "First Bank",
      accountType: "investment",
      mask: "5678",
      currentBalance: 900,
    },
  ],
  cashFlow: 500,
  savingsRate: 25,
  monthlyIncome: 2000,
  monthlyTrend: [
    { month: "Jan 2026", income: 2000, expenses: 1700, savings: 300 },
    { month: "Feb 2026", income: 2000, expenses: 2100, savings: -100 },
  ],
};

function answer(data: unknown, status = 200) {
  server.use(
    rest.get("http://localhost/api/financial/dashboard", (_req, res, ctx) =>
      res(ctx.status(status), ctx.json({ data })),
    ),
  );
}

describe("SavingsTracker", () => {
  it("shows cash balances and monthly cash flow, with no invented interest", async () => {
    answer(DASHBOARD);
    render(<SavingsTracker />);

    expect(await screen.findByText("Rainy day")).toBeInTheDocument();
    expect(screen.queryByText("Brokerage")).not.toBeInTheDocument();
    expect(screen.getByText("25.0%")).toBeInTheDocument();
    expect(screen.getByText("-$100")).toBeInTheDocument();
    expect(screen.getByText("$18,000")).toBeInTheDocument();
    expect(screen.queryByText(/interest earned/i)).not.toBeInTheDocument();
  });

  it("shows no savings rate without income, and no history bars", async () => {
    answer({ ...DASHBOARD, monthlyIncome: 0, monthlyTrend: [] });
    render(<SavingsTracker />);

    expect(await screen.findByText("No data")).toBeInTheDocument();
    expect(screen.getByText("No monthly history yet.")).toBeInTheDocument();
  });

  it("invites linking when there is no cash account", async () => {
    answer({ ...DASHBOARD, accounts: [] });
    render(<SavingsTracker />);

    expect(
      await screen.findByText("No cash accounts linked"),
    ).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    answer(null, 500);
    render(<SavingsTracker />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    answer(DASHBOARD);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Rainy day")).toBeInTheDocument();
  });
});
