import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import DebtStrategyPage from "../page";

const DEBTS = "http://localhost/api/credit-builder/debts";

const serve = (debts: unknown) =>
  server.use(rest.get(DEBTS, (_req, res, ctx) => res(ctx.json({ debts }))));

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function addDebt() {
  type(/^Name/, "My loan");
  type(/^Balance/, "1200");
  type(/^Interest rate/, "0");
  type(/^Minimum payment/, "20");
  fireEvent.click(screen.getByRole("button", { name: "Add debt" }));
}

describe("Debt payoff comparison", () => {
  it("starts with no debts when none are recorded", async () => {
    serve([]);
    render(<DebtStrategyPage />);

    expect(await screen.findByText(/None yet\. Add a debt/)).toBeInTheDocument();
    expect(screen.queryByText("Your budget")).toBeNull();
  });

  it("reads recorded debts, whatever shape the numbers arrive in", async () => {
    serve([
      { creditorName: "Store card", balance: "500.40", minimumPayment: "25", interestRate: "bad" },
      {},
    ]);
    render(<DebtStrategyPage />);

    expect(await screen.findByText("Store card")).toBeInTheDocument();
    expect(
      screen.getByText(/\$500 at 0%, minimum \$25 a month/),
    ).toBeInTheDocument();
    expect(screen.getByText("Unnamed debt")).toBeInTheDocument();
  });

  it("compares orders over an entered debt and budget", async () => {
    serve([]);
    render(<DebtStrategyPage />);
    await screen.findByText(/None yet/);

    expect(screen.getByRole("button", { name: "Add debt" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("This is a credit card"));
    addDebt();
    type(/each month/i, "100");

    expect(screen.getByText("My loan")).toBeInTheDocument();
    expect(screen.getAllByText("1 year")).toHaveLength(3);
  });

  it("leaves a debt out when asked", async () => {
    serve([{ id: "d", name: "Store card", balance: 500 }]);
    render(<DebtStrategyPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Leave out Store card" }),
    );
    expect(screen.queryByText("Store card")).toBeNull();
  });

  it("still works by hand when the recorded debts fail, and can retry", async () => {
    server.use(rest.get(DEBTS, (_req, res, ctx) => res(ctx.status(500))));
    render(<DebtStrategyPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /could not load your recorded debts/i,
    );
    addDebt();
    expect(screen.getByText("My loan")).toBeInTheDocument();

    serve([{ id: "d", name: "Store card", balance: 500 }]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Store card")).toBeInTheDocument();
  });

  it("quotes no lender rate or approval", async () => {
    serve([]);
    const { container } = render(<DebtStrategyPage />);
    await screen.findByText(/None yet/);
    expect(container).not.toHaveTextContent(/\d+(\.\d+)?%|approv|points/i);
  });
});
