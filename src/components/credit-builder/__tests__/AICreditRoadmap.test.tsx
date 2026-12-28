/**
 * The roadmap shows recorded scores and saved actions. The route also returns
 * target scores, dates and points per action, and none of those may reach the
 * screen: they would promise a result.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AICreditRoadmap from "../AICreditRoadmap";

const ROADMAP = "http://localhost/api/financial/credit-builder/ai-roadmap";

const ACTIONS = [
  { id: "a", title: "Set up autopay", category: "payment_history", completed: true, impact: 12 },
  { id: "b", title: "Pay down a card", category: "utilization", completed: false, impact: 22 },
];

function serve(over: {
  prioritizedActions?: unknown[];
  currentScore?: number;
  startingScore?: number;
  daysElapsed?: number;
}) {
  const { prioritizedActions = ACTIONS, ...metrics } = over;
  server.use(
    rest.get(ROADMAP, (_req, res, ctx) =>
      res(
        ctx.json({
          data: {
            prioritizedActions,
            timelinePredictions: [{ currentScore: 668, targetScore: 799 }],
            progressMetrics: {
              currentScore: 668,
              startingScore: 640,
              targetScore: 799,
              daysElapsed: 90,
              ...metrics,
            },
          },
        }),
      ),
    ),
  );
}

describe("AICreditRoadmap", () => {
  it("announces loading", () => {
    render(<AICreditRoadmap />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your roadmap");
  });

  it("shows the recorded score, its change and the saved actions", async () => {
    serve({});
    render(<AICreditRoadmap />);

    expect(await screen.findByText("668")).toBeInTheDocument();
    expect(screen.getByText(/Up 28 over 90 days on record/)).toBeInTheDocument();
    expect(screen.getByText("1 of 2 done")).toBeInTheDocument();
    expect(screen.getByText("Set up autopay")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText("To do")).toBeInTheDocument();
  });

  it("shows no target score, points or success figure the route sends", async () => {
    serve({});
    render(<AICreditRoadmap />);
    await screen.findByText("668");

    expect(screen.queryByText(/799/)).toBeNull();
    expect(screen.queryByText(/pts|points|success|confidence/i)).toBeNull();
  });

  it.each([
    [{ currentScore: 640, daysElapsed: 1 }, /No change over 1 day on record/],
    [{ currentScore: 630 }, /Down 10 over 90 days on record/],
  ])("describes the change honestly for %j", async (metrics, text) => {
    serve(metrics);
    render(<AICreditRoadmap />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("says when there are no saved actions", async () => {
    serve({ prioritizedActions: [] });
    render(<AICreditRoadmap />);
    expect(
      await screen.findByText("You have no saved actions yet."),
    ).toBeInTheDocument();
  });

  it("explains where a roadmap comes from when there is nothing on file", async () => {
    serve({ prioritizedActions: [], currentScore: 0, startingScore: 0 });
    render(<AICreditRoadmap />);

    expect(
      await screen.findByText("Your roadmap starts with a credit score"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to credit reports" }),
    ).toHaveAttribute("href", "/credit-reports");
  });

  it("hides and shows the roadmap", async () => {
    serve({});
    render(<AICreditRoadmap />);

    fireEvent.click(await screen.findByRole("button", { name: "Hide roadmap" }));
    expect(screen.queryByText("668")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show roadmap" }));
    expect(screen.getByText("668")).toBeInTheDocument();
  });

  it.each([
    ["a server error", rest.get(ROADMAP, (_q, res, ctx) => res(ctx.status(500)))],
    ["an empty body", rest.get(ROADMAP, (_q, res, ctx) => res(ctx.json({})))],
  ])("shows an error and recovers on retry after %s", async (_name, handler) => {
    server.use(handler);
    render(<AICreditRoadmap />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load your roadmap.",
    );
    serve({});
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("668")).toBeInTheDocument();
  });
});
