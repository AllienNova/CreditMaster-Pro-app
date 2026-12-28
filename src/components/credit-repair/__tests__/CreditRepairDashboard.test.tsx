import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import CreditRepairDashboard from "../CreditRepairDashboard";

const respond = (status: number, data: unknown = []) =>
  server.use(
    rest.get("http://localhost/api/credit-repair/quick-wins", (_req, res, ctx) =>
      res(ctx.status(status), ctx.json({ success: true, data })),
    ),
  );

const item = (id: string) => ({
  id,
  title: `Item ${id}`,
  description: "What to look at",
  steps: ["First step"],
  // What the API still sends and the screen must not repeat.
  impact: 35,
  successRate: 95,
  timeline: "30 days",
});

describe("CreditRepairDashboard", () => {
  it("lists what to check, links the right tool, and hides the constants", async () => {
    respond(200, [item("pay_down_utilization"), item("unknown")]);
    const { container } = render(<CreditRepairDashboard />);

    expect(await screen.findByText("Item pay_down_utilization")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/credit-repair/cards");
    expect(container.textContent).not.toMatch(/35|95|points|success|30 days/);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("says so when there is nothing to check", async () => {
    respond(200, []);
    render(<CreditRepairDashboard />);
    expect(await screen.findByText(/Nothing to check yet/)).toBeInTheDocument();
  });

  it("shows an error with a retry that works", async () => {
    respond(500);
    render(<CreditRepairDashboard />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    respond(200, [item("dispute_errors")]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Open disputes" })).toBeInTheDocument();
  });
});
