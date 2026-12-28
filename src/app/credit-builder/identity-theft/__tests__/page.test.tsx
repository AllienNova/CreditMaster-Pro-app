import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import IdentityTheftPage from "../page";

const ACCOUNTS =
  "http://localhost/api/credit-builder/identity-theft/accounts";

const serve = (body: Record<string, unknown>) =>
  server.use(rest.get(ACCOUNTS, (_req, res, ctx) => res(ctx.json(body))));

describe("Identity theft checklist", () => {
  it("counts ticks and says they are not saved", async () => {
    serve({ accounts: [] });
    render(<IdentityTheftPage />);
    await screen.findByText(/None are recorded/);

    const box = screen.getByRole("checkbox", { name: "Place a fraud alert" });
    fireEvent.click(box);
    expect(screen.getByText(/1 of 10 steps ticked/)).toHaveTextContent(
      /not saved/i,
    );
    fireEvent.click(box);
    expect(screen.getByText(/0 of 10 steps ticked/)).toBeInTheDocument();
  });

  it("lists the accounts on record, with an amount only when there is one", async () => {
    serve({
      accounts: [
        { id: "1", type: "credit_card", creditor: "Bank A", amountOwed: 1250, status: "under_review" },
        { id: "2", type: "loan", creditor: "Bank B", status: "open" },
      ],
    });
    render(<IdentityTheftPage />);

    expect(await screen.findByText("Bank A")).toBeInTheDocument();
    expect(
      screen.getByText("credit card, under review, $1,250"),
    ).toBeInTheDocument();
    expect(screen.getByText("loan, open")).toBeInTheDocument();
  });

  it("does not report zero accounts when the read fails", async () => {
    server.use(rest.get(ACCOUNTS, (_req, res, ctx) => res(ctx.status(500))));
    render(<IdentityTheftPage />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/None are recorded/)).toBeNull();

    serve({});
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/None are recorded/)).toBeInTheDocument();
  });
});
