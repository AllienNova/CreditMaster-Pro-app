import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import InvestmentPortfolio from "../InvestmentPortfolio";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));

const account = (id: string, name: string, type: string, balance: number) => ({
  id,
  accountName: name,
  institutionName: "First Broker",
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

describe("InvestmentPortfolio", () => {
  it("shows balances only: no gain, return or asset mix", async () => {
    answer([
      account("1", "Brokerage", "investment", 50000),
      account("2", "Retirement", "investment", 120000),
      account("3", "Checking", "depository", 5000),
    ]);
    render(<InvestmentPortfolio />);

    expect(await screen.findByText("$170,000")).toBeInTheDocument();
    expect(screen.getByText("Retirement")).toBeInTheDocument();
    expect(screen.queryByText("Checking")).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.queryByText("Bonds")).not.toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    answer([account("3", "Checking", "depository", 5000)]);
    render(<InvestmentPortfolio />);

    expect(
      await screen.findByText("No investment accounts"),
    ).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    answer(null, 500);
    render(<InvestmentPortfolio />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    answer([account("1", "Brokerage", "investment", 50000)]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Brokerage")).toBeInTheDocument();
  });
});
