import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import DebtManagement from "../DebtManagement";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));

const account = (id: string, name: string, type: string, balance: number) => ({
  id,
  accountName: name,
  institutionName: "First Bank",
  accountType: type,
  mask: "1234",
  currentBalance: balance,
});

function answer(data: unknown, status = 200) {
  server.use(
    rest.get("http://localhost/api/financial/accounts", (_req, res, ctx) =>
      res(ctx.status(status), ctx.json({ data })),
    ),
  );
}

describe("DebtManagement", () => {
  it("shows linked balances and no invented rate, minimum or due date", async () => {
    answer([
      account("1", "Card", "credit", 1000),
      account("2", "Car", "loan", 9000),
      account("3", "Checking", "depository", 5000),
    ]);
    render(<DebtManagement />);

    expect(await screen.findByText("$10,000")).toBeInTheDocument();
    expect(screen.queryByText("Checking")).not.toBeInTheDocument();
    expect(screen.queryByText(/%|minimum|due/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plan a payoff" })).toHaveAttribute(
      "href",
      "/financial/debt",
    );
  });

  it("shows an empty state", async () => {
    answer([]);
    render(<DebtManagement />);

    expect(await screen.findByText("No linked debts")).toBeInTheDocument();
  });

  it("shows an error, not an empty list, and retries", async () => {
    answer(null, 500);
    render(<DebtManagement />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("No linked debts")).not.toBeInTheDocument();

    answer([account("1", "Card", "credit", 1000)]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Card")).toBeInTheDocument();
  });
});
