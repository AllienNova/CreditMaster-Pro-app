import { fireEvent, render, screen, within } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import CreditReportsPage from "../page";

const STORED = "http://localhost/api/credit-repair/reports";
const PULL = "http://localhost/api/credit-bureau/report";

const stored = (id: string, bureau: string, score: number, reportDate = "2026-12-01") => ({
  id,
  bureau,
  score,
  reportDate,
  accounts: [{ id: `${id}-a`, creditor_name: `${bureau} account ${id}` }],
});

const answer = (reports: unknown[]) =>
  server.use(rest.get(STORED, (_req, res, ctx) => res(ctx.json({ success: true, data: { reports } }))));

describe("CreditReportsPage", () => {
  it("never contacts a bureau just because it was opened", async () => {
    const pulled = jest.fn();
    server.use(
      rest.get(PULL, (_req, res, ctx) => {
        pulled();
        return res(ctx.json({ success: true, data: {} }));
      }),
    );
    answer([]);
    render(<CreditReportsPage />);
    await screen.findByText("No credit reports on your account");
    expect(pulled).not.toHaveBeenCalled();
  });

  it("shows one score per bureau and opens the newest report", async () => {
    answer([
      stored("r1", "experian", 712),
      stored("r2", "equifax", 698),
      stored("r3", "experian", 650, "2026-06-01"),
    ]);
    render(<CreditReportsPage />);

    expect(await screen.findByText("712")).toBeInTheDocument();
    expect(screen.getByText("698")).toBeInTheDocument();
    expect(screen.queryByText("650")).toBeNull();
    expect(screen.getByText("experian account r1")).toBeInTheDocument();
  });

  it("opens the report the reader picks", async () => {
    answer([stored("r1", "experian", 712), stored("r3", "experian", 650, "2026-06-01")]);
    render(<CreditReportsPage />);

    const picker = await screen.findByLabelText("Report to view");
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Experian, Dec 1, 2026",
      "Experian, Jun 1, 2026",
    ]);
    fireEvent.change(picker, { target: { value: "r3" } });
    expect(screen.getByText("experian account r3")).toBeInTheDocument();
  });

  it("invents no score change, factors or advice", async () => {
    answer([stored("r1", "experian", 712)]);
    const { container } = render(<CreditReportsPage />);
    await screen.findByText("712");
    expect(container.textContent).not.toMatch(/\+15|45%|28 Strategies|On-time payment history/);
  });

  it("reports a failed load as a failure and can retry", async () => {
    server.use(rest.get(STORED, (_req, res, ctx) => res(ctx.status(500), ctx.json({ error: "down" }))));
    render(<CreditReportsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load your credit reports.");
    expect(screen.queryByText("No credit reports on your account")).toBeNull();

    answer([stored("r1", "experian", 712)]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("712")).toBeInTheDocument();
  });
});
