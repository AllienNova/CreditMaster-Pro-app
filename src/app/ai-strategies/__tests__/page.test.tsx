/**
 * AI strategies page: reading the two routes' real answers.
 *
 * The page read `.strategies` from /api/ai/recommend-strategy and
 * `.execution_plan` from /api/ai/orchestrate. The routes answer
 * `{ success, recommendation, timestamp }` and
 * `{ success, orchestration, timestamp }`; casts (`as T`) hid the mismatch
 * from tsc, and the response-envelope gate's regex binder never read a cast.
 * These tests pin the page to the routes' shapes. A failed answer, or one
 * without those keys, is reported as a failure, never as a loan with no
 * strategies.
 *
 * They do not cover the request: the page posts `{ loan_id }` where the route
 * requires `loans`, so in production every call is a 400. That, and whether
 * this page should exist while its engine returns canned values, is an owner
 * decision recorded in docs/specs/ai-strategies-wiring.md.
 *
 * Network is mocked with MSW handlers, never global.fetch (see
 * src/app/credit-builder/freeze/__tests__/page.test.tsx).
 */

import { Profiler } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import AIStrategiesPage from "../page";

let mockSearch = "loan=loan-1";
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

beforeEach(() => {
  mockSearch = "loan=loan-1";
});

const RECOMMEND = "http://localhost/api/ai/recommend-strategy";
const ORCHESTRATE = "http://localhost/api/ai/orchestrate";

const STRATEGY = {
  loan_id: "loan-1",
  recommendation_id: "rec-1",
  ai_confidence_score: 0.5,
  predictive_analysis: {
    predicted_success_rate: 0.5,
    predicted_timeline: 90,
    predicted_credit_impact: 0,
    predicted_financial_impact: 0,
    confidence_level: 0.5,
    key_success_factors: [],
    potential_obstacles: [],
    mitigation_strategies: [],
  },
  automation_level: 1,
  expected_outcomes: ["Servicer review requested"],
  risk_mitigation: [],
  created_at: "2026-10-01T00:00:00Z",
};

const PLAN = {
  execution_id: "exec-1",
  recommendation_id: "rec-1",
  loan_id: "loan-1",
  status: "pending_review",
};

const SECOND_STRATEGY = { ...STRATEGY, recommendation_id: "rec-2" };
const SECOND_PLAN = { ...PLAN, execution_id: "exec-2", recommendation_id: "rec-2" };

function answer(url: string, body: Record<string, unknown>, status = 200) {
  server.use(rest.post(url, (_req, res, ctx) => res(ctx.status(status), ctx.json(body))));
}

/** Gives the replaced request every chance to land before asserting it didn't. */
const settle = () => new Promise((settled) => setTimeout(settled, 50));

describe("AI strategies page", () => {
  it("lists the strategies the route returns under `recommendation`", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });

    render(<AIStrategiesPage />);

    expect(await screen.findByText("ID: rec-1")).toBeInTheDocument();
    expect(screen.queryByText("No strategies available for this loan")).not.toBeInTheDocument();
  });

  it("shows the plan the route returns under `orchestration`", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    answer(ORCHESTRATE, { success: true, orchestration: PLAN, timestamp: "t" });
    const user = userEvent.setup();

    render(<AIStrategiesPage />);
    await user.click(await screen.findByRole("button", { name: "Generate Execution Plan" }));

    expect(await screen.findByText("exec-1")).toBeInTheDocument();
    expect(screen.getByText("Pending Review")).toBeInTheDocument();
  });

  it("starts on the first strategy the route lists", async () => {
    answer(RECOMMEND, {
      success: true,
      recommendation: [STRATEGY, { ...SECOND_STRATEGY, ai_confidence_score: 0.9 }],
      timestamp: "t",
    });

    render(<AIStrategiesPage />);

    expect(await screen.findByText(/Our AI models are 50% confident/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Predictive Analysis" })).toBeEnabled();
  });

  it("says so when the recommendation request fails, as every one does today", async () => {
    answer(RECOMMEND, { error: "Missing required field: loans (array)" }, 400);

    render(<AIStrategiesPage />);

    expect(await screen.findByText("Failed to fetch strategies")).toBeInTheDocument();
    expect(screen.queryByText("No strategies available for this loan")).not.toBeInTheDocument();
  });

  it("says the loan has no strategies only when the route answers an empty list", async () => {
    answer(RECOMMEND, { success: true, recommendation: [], timestamp: "t" });

    render(<AIStrategiesPage />);

    expect(await screen.findByText("No strategies available for this loan")).toBeInTheDocument();
    expect(screen.queryByText("Failed to fetch strategies")).not.toBeInTheDocument();
  });

  it("does not call an answer without strategies an empty list", async () => {
    answer(RECOMMEND, { success: true, timestamp: "t" });

    render(<AIStrategiesPage />);

    expect(await screen.findByText("Failed to fetch strategies")).toBeInTheDocument();
    expect(screen.queryByText("No strategies available for this loan")).not.toBeInTheDocument();
  });

  it("does not open a plan the answer did not carry", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    answer(ORCHESTRATE, { success: true, timestamp: "t" });
    const user = userEvent.setup();

    render(<AIStrategiesPage />);
    await user.click(await screen.findByRole("button", { name: "Generate Execution Plan" }));

    expect(await screen.findByText("Failed to generate execution plan")).toBeInTheDocument();
  });

  it("does not keep the last loan's strategies when the next loan's request fails", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    const { rerender } = render(<AIStrategiesPage />);
    expect(await screen.findByText("ID: rec-1")).toBeInTheDocument();

    answer(RECOMMEND, { error: "Missing required field: loans (array)" }, 400);
    mockSearch = "loan=loan-2";
    rerender(<AIStrategiesPage />);

    expect(await screen.findByText("Failed to fetch strategies")).toBeInTheDocument();
    expect(screen.queryByText("ID: rec-1")).not.toBeInTheDocument();
  });

  it("does not keep the first plan when the next one fails", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    answer(ORCHESTRATE, { success: true, orchestration: PLAN, timestamp: "t" });
    const user = userEvent.setup();
    render(<AIStrategiesPage />);
    await user.click(await screen.findByRole("button", { name: "Generate Execution Plan" }));
    expect(await screen.findByText("exec-1")).toBeInTheDocument();

    answer(ORCHESTRATE, { error: "Missing required fields: strategies, loans" }, 400);
    await user.click(screen.getByRole("button", { name: "Strategy Recommendations" }));
    await user.click(screen.getByRole("button", { name: "Generate Execution Plan" }));

    expect(await screen.findByText("Failed to generate execution plan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Execution Plan" })).toBeDisabled();
  });

  it("clears a failed plan's message once a plan is generated", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    answer(ORCHESTRATE, { error: "Missing required fields: strategies, loans" }, 400);
    const user = userEvent.setup();
    render(<AIStrategiesPage />);
    await user.click(await screen.findByRole("button", { name: "Generate Execution Plan" }));
    expect(await screen.findByText("Failed to generate execution plan")).toBeInTheDocument();

    answer(ORCHESTRATE, { success: true, orchestration: PLAN, timestamp: "t" });
    await user.click(screen.getByRole("button", { name: "Generate Execution Plan" }));

    expect(await screen.findByText("exec-1")).toBeInTheDocument();
    expect(screen.queryByText("Failed to generate execution plan")).not.toBeInTheDocument();
  });

  // A replaced request must neither end the wait for its successor nor land
  // its answer after it, so each test holds both requests and releases the
  // replaced one last.
  it("waits for the loan asked for last, and never shows the loan it replaced", async () => {
    const release: Array<() => void> = [];
    server.use(
      rest.post(RECOMMEND, async (_req, res, ctx) => {
        const first = release.length === 0;
        await new Promise<void>((done) => release.push(done));
        return first
          ? res(ctx.json({ success: true, recommendation: [STRATEGY], timestamp: "t" }))
          : res(ctx.status(400), ctx.json({ error: "Missing required field: loans (array)" }));
      }),
    );
    const { rerender } = render(<AIStrategiesPage />);
    await waitFor(() => expect(release).toHaveLength(1));

    mockSearch = "loan=loan-2";
    rerender(<AIStrategiesPage />);
    await waitFor(() => expect(release).toHaveLength(2));
    await settle();
    expect(screen.queryByRole("heading", { name: "AI-Powered Strategies" })).not.toBeInTheDocument();

    release[1]();
    expect(await screen.findByText("Failed to fetch strategies")).toBeInTheDocument();
    release[0]();
    await settle();

    expect(screen.queryByText("ID: rec-1")).not.toBeInTheDocument();
    expect(screen.getByText("Failed to fetch strategies")).toBeInTheDocument();
  });

  it("shows the plan asked for last, and never the plan it replaced", async () => {
    answer(RECOMMEND, {
      success: true,
      recommendation: [STRATEGY, SECOND_STRATEGY],
      timestamp: "t",
    });
    const release = new Map<string, () => void>();
    server.use(
      rest.post(ORCHESTRATE, async (req, res, ctx) => {
        const { strategy_id } = (await req.json()) as { strategy_id: string };
        await new Promise<void>((done) => release.set(strategy_id, done));
        const plan = strategy_id === "rec-1" ? PLAN : SECOND_PLAN;
        return res(ctx.json({ success: true, orchestration: plan, timestamp: "t" }));
      }),
    );
    const user = userEvent.setup();
    render(<AIStrategiesPage />);
    const [first, second] = await screen.findAllByRole("button", {
      name: "Generate Execution Plan",
    });

    await user.click(first);
    await waitFor(() => expect(release.has("rec-1")).toBe(true));
    await user.click(second);
    await waitFor(() => expect(release.has("rec-2")).toBe(true));
    await settle();
    expect(screen.queryByText(/abort/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Execution Plan" })).toBeDisabled();

    release.get("rec-2")?.();
    expect(await screen.findByText("exec-2")).toBeInTheDocument();
    release.get("rec-1")?.();
    await settle();

    expect(screen.getByText("exec-2")).toBeInTheDocument();
    expect(screen.queryByText("exec-1")).not.toBeInTheDocument();
  });

  it("does not open a plan asked for under a loan the page has left", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    const release: Array<() => void> = [];
    server.use(
      rest.post(ORCHESTRATE, async (_req, res, ctx) => {
        await new Promise<void>((done) => release.push(done));
        return res(ctx.json({ success: true, orchestration: PLAN, timestamp: "t" }));
      }),
    );
    const user = userEvent.setup();
    const { rerender } = render(<AIStrategiesPage />);
    await user.click(await screen.findByRole("button", { name: "Generate Execution Plan" }));
    await waitFor(() => expect(release).toHaveLength(1));

    answer(RECOMMEND, {
      success: true,
      recommendation: [{ ...SECOND_STRATEGY, loan_id: "loan-2" }],
      timestamp: "t",
    });
    mockSearch = "loan=loan-2";
    rerender(<AIStrategiesPage />);
    expect(await screen.findByText("ID: rec-2")).toBeInTheDocument();
    release[0]();
    await settle();

    expect(screen.queryByText("exec-1")).not.toBeInTheDocument();
    expect(screen.getByText("ID: rec-2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Execution Plan" })).toBeDisabled();
  });

  // Profiler's onRender runs on each commit, before anything is painted: the
  // commit that changes the loan must already show none of the last one.
  it("draws nothing of the last loan in the commit that changes it", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    const commits: boolean[] = [];
    const record = () => commits.push(screen.queryByText("ID: rec-1") !== null);
    const page = () => (
      <Profiler id="strategies" onRender={record}>
        <AIStrategiesPage />
      </Profiler>
    );
    const { rerender } = render(page());
    await screen.findByText("ID: rec-1");
    server.use(rest.post(RECOMMEND, () => new Promise<never>(() => undefined)));
    commits.length = 0;

    mockSearch = "loan=loan-2";
    rerender(page());

    expect(commits.length).toBeGreaterThan(0);
    expect(commits.some(Boolean)).toBe(false);
  });

  it("shows no loan's strategies once no loan is chosen", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    const { rerender } = render(<AIStrategiesPage />);
    await screen.findByText("ID: rec-1");

    mockSearch = "";
    rerender(<AIStrategiesPage />);

    expect(screen.getByRole("heading", { name: "No Loan Selected" })).toBeInTheDocument();
    expect(screen.queryByText("ID: rec-1")).not.toBeInTheDocument();
  });

  it.each([
    ["says it failed", { success: false, recommendation: [], timestamp: "t" }],
    ["is about another loan", { success: true, recommendation: [{ ...STRATEGY, loan_id: "loan-2" }], timestamp: "t" }],
  ])("does not show a list of strategies that %s", async (_why, body) => {
    answer(RECOMMEND, body);

    render(<AIStrategiesPage />);

    expect(await screen.findByText("Failed to fetch strategies")).toBeInTheDocument();
    expect(screen.queryByText("No strategies available for this loan")).not.toBeInTheDocument();
    expect(screen.queryByText("ID: rec-1")).not.toBeInTheDocument();
  });

  it.each([
    ["says it failed", { success: false, orchestration: PLAN, timestamp: "t" }],
    ["is for another strategy", { success: true, orchestration: SECOND_PLAN, timestamp: "t" }],
    ["is for another loan", { success: true, orchestration: { ...PLAN, loan_id: "loan-2" }, timestamp: "t" }],
  ])("does not open a plan that %s", async (_why, body) => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    answer(ORCHESTRATE, body);
    const user = userEvent.setup();

    render(<AIStrategiesPage />);
    await user.click(await screen.findByRole("button", { name: "Generate Execution Plan" }));

    expect(await screen.findByText("Failed to generate execution plan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Execution Plan" })).toBeDisabled();
  });

  it("says so when the plan request fails", async () => {
    answer(RECOMMEND, { success: true, recommendation: [STRATEGY], timestamp: "t" });
    answer(ORCHESTRATE, { error: "Missing required fields: strategies, loans" }, 400);
    const user = userEvent.setup();

    render(<AIStrategiesPage />);
    await user.click(await screen.findByRole("button", { name: "Generate Execution Plan" }));

    expect(await screen.findByText("Failed to generate execution plan")).toBeInTheDocument();
  });
});
