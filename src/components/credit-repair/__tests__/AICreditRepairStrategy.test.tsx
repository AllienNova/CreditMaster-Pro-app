/**
 * The repair plan states what to do. It must never show a number of points,
 * odds of success or a projected score.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import type { RepairStrategy } from "@/lib/credit-repair/repair-strategy";
import AICreditRepairStrategy from "../AICreditRepairStrategy";

const URL = "http://localhost/api/financial/credit-repair/ai-strategy";

const plan: RepairStrategy = {
  prioritizedActions: [
    {
      id: "a",
      title: "Review Example Collections, and dispute it if it is wrong",
      description: "Compare it with your own records.",
      category: "dispute",
      timeframe: "Bureaus usually have 30 days to investigate",
      priority: "critical",
      steps: ["Is this account yours?"],
      cost: "Free. Bureaus must investigate disputes at no charge",
    },
    {
      id: "b",
      title: "Bring card utilization down from 60% to 10%",
      description: "You carry $6,000 against $10,000 of limit.",
      category: "utilization",
      timeframe: "Shows once each card reports its next statement",
      priority: "high",
      steps: [],
      cost: "$5,000 toward balances you already owe",
    },
  ],
  strategyOptimizations: [
    { id: "1", strategy: "Start with disputes", description: "Check the item.", pros: ["Costs nothing"], cons: ["Needs documents"], bestFor: [] },
    { id: "2", strategy: "Start with card balances", description: "Pay down.", pros: [], cons: [], bestFor: [] },
  ],
};

const respond = (status: number, data?: RepairStrategy) =>
  server.use(
    rest.get(URL, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json({ success: status === 200, data })),
    ),
  );

describe("AICreditRepairStrategy", () => {
  it("shows the plan with no promised numbers", async () => {
    respond(200, plan);
    const { container } = render(<AICreditRepairStrategy />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(
      await screen.findByRole("heading", { level: 2, name: "Your repair plan" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Do first")).toBeInTheDocument();
    expect(screen.getByText("Is this account yours?")).toBeInTheDocument();
    expect(screen.getByText("Start with disputes")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/points|pts|% success|probability|\+\d/i);
  });

  it("offers somewhere to go when there is nothing to plan", async () => {
    respond(200, { prioritizedActions: [], strategyOptimizations: [] });
    render(<AICreditRepairStrategy />);
    expect(await screen.findByRole("link", { name: "Go to credit reports" })).toHaveAttribute("href", "/credit-reports");
  });

  it("shows an error, then recovers on retry", async () => {
    respond(500);
    render(<AICreditRepairStrategy />);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not load");

    respond(200, plan);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Do first")).toBeInTheDocument();
  });
});
