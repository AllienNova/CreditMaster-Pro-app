/**
 * Card utilization and payment timing work from the reader's own cards or what
 * they type, never from an example card, and never turn into score points.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import PaymentTimingOptimizer from "../PaymentTimingOptimizer";
import UtilizationOptimizer from "../UtilizationOptimizer";

const respond = (status: number, accounts: unknown[] = []) =>
  server.use(
    rest.get("http://localhost/api/credit-repair/accounts", (_req, res, ctx) =>
      res(ctx.status(status), ctx.json({ accounts })),
    ),
  );

const onFile = (over = {}) => ({
  id: "acct",
  creditorName: "Example Bank",
  accountType: "credit_card",
  balance: 600,
  creditLimit: 1000,
  openedDate: null,
  closedDate: null,
  ...over,
});

const type = (label: string, value: string, index = 0) =>
  fireEvent.change(screen.getAllByLabelText(label)[index], { target: { value } });

describe("UtilizationOptimizer", () => {
  it("fills in open cards on file and leaves out loans and closed cards", async () => {
    respond(200, [
      onFile(),
      onFile({ id: "loan", creditorName: "Loan", creditLimit: null }),
      onFile({ id: "old", creditorName: "Closed", closedDate: "2024-01-01" }),
    ]);
    render(<UtilizationOptimizer />);
    expect(await screen.findByLabelText("Card name")).toHaveValue("Example Bank");
    expect(screen.getByText(/Filled in from/)).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
  });

  it("starts blank, not with an example, when nothing is on file", async () => {
    respond(200);
    render(<UtilizationOptimizer />);
    expect(await screen.findByLabelText("Balance ($)")).toHaveValue(null);
    expect(screen.getByLabelText("Credit limit ($)")).toHaveValue(null);
    expect(screen.queryByText("Overall utilization")).toBeNull();
  });

  it("plans a payment from what was typed, with no points", async () => {
    respond(500);
    const { container } = render(<UtilizationOptimizer />);
    expect(await screen.findByRole("alert")).toHaveTextContent("still enter them");

    type("Balance ($)", "900");
    type("Credit limit ($)", "1000");
    type("How much can you pay now? ($)", "1000");
    expect(screen.getByText(/Pay \$900, leaving \$0 \(0% used\)/)).toBeInTheDocument();
    expect(screen.getByText(/from 90% to 0%.*\$100 left over/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/points|pts|\+\d/i);
  });

  it("adds and removes cards", async () => {
    respond(200);
    render(<UtilizationOptimizer />);
    fireEvent.click(await screen.findByRole("button", { name: "Add a card" }));
    type("Card name", "Second", 1);
    expect(screen.getAllByLabelText("Card name")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Remove Second" }));
    expect(screen.getAllByLabelText("Card name")).toHaveLength(1);
  });
});

describe("PaymentTimingOptimizer", () => {
  it("gives no date until the statement day is known", async () => {
    respond(200, [onFile()]);
    const { container } = render(<PaymentTimingOptimizer />);
    expect(await screen.findByText(/Add the balance, limit and statement date/)).toBeInTheDocument();

    type("Statement day (1 to 31)", "15");
    expect(screen.getByText(/Pay \$500 by \w+ \d+ to report 10% or less/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/points|Day -?\d/);

    type("Statement day (1 to 31)", "40");
    expect(screen.queryByText(/Pay \$500/)).toBeNull();
  });

  it("says when a card is already low enough", async () => {
    respond(200, [onFile({ balance: 50 })]);
    render(<PaymentTimingOptimizer />);
    await screen.findByLabelText("Card name");
    type("Statement day (1 to 31)", "15");
    expect(screen.getByText(/already at 10% or less/)).toBeInTheDocument();
  });

  it("still works when the accounts cannot be read", async () => {
    respond(500);
    render(<PaymentTimingOptimizer />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add a card" }));
    expect(screen.getAllByLabelText("Card name")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Remove Card 2" }));
    expect(screen.getAllByLabelText("Card name")).toHaveLength(1);
  });
});
