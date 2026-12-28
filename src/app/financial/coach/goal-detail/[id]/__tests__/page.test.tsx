/**
 * Goal detail — response-envelope regression coverage.
 *
 * The route answers `{ success: true, data: GoalDetail }`. The page read
 * `data.goal`, a key the route has never returned, and fell through to
 * `setGoal(data as GoalDetail)` — assigning the envelope itself. So `goal.name`
 * was undefined, `goal.status` was undefined, and `goal.status.charAt(0)` threw
 * on render. The visible symptom was the error boundary's "We couldn't load
 * your financial data" on a goal that had fetched perfectly, which sent anyone
 * debugging it at the API instead of the component.
 *
 * The `as GoalDetail` cast is what kept tsc quiet about the whole thing, so
 * types cannot be the guard here. These tests are.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { Suspense } from "react";
import { render, screen, cleanup, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import GoalDetailPage from "../page";

const GOAL = "http://localhost/api/financial/goals/g-1";

function goal(over: Record<string, unknown> = {}) {
  return {
    id: "g-1",
    type: "emergency_fund",
    name: "Rainy Day Fund",
    targetAmount: 10000,
    currentAmount: 2500,
    targetDate: "2027-01-01T00:00:00.000Z",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

/**
 * The page takes `params` as a promise and unwraps it with React's `use`, so
 * the first render suspends. The retry lands in a microtask; without flushing
 * one inside `act` the tree stays on the fallback forever and every assertion
 * below fails against "loading params" rather than against the page.
 */
async function renderPage() {
  await act(async () => {
    render(
      <Suspense fallback={<div>loading params</div>}>
        <GoalDetailPage params={Promise.resolve({ id: "g-1" })} />
      </Suspense>
    );
  });
}

function respondWith(body: Record<string, unknown>, status = 200) {
  server.use(
    rest.get(GOAL, (_req, res, ctx) => res(ctx.status(status), ctx.json(body)))
  );
}

describe("goal detail page", () => {
  afterEach(cleanup);

  it("renders the goal carried in the route's `data` envelope", async () => {
    respondWith({ success: true, data: goal() });

    await renderPage();

    expect(await screen.findByText("Rainy Day Fund")).toBeInTheDocument();
    expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("does not surface a load error for a goal that loaded", async () => {
    respondWith({ success: true, data: goal() });

    await renderPage();

    await screen.findByText("Rainy Day Fund");
    expect(screen.queryByText(/couldn't load/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/failed to load/i)).not.toBeInTheDocument();
  });

  it("renders a goal whose status the API omitted, instead of throwing", async () => {
    // `status` is NOT NULL in the table, so this is defence against a partial
    // select rather than a shape the DB produces today. It is here because the
    // crash was a `.charAt` on undefined, and an unguarded render of a missing
    // optional field is the same defect wearing a different field name.
    const withoutStatus = goal();
    delete (withoutStatus as { status?: unknown }).status;
    respondWith({ success: true, data: withoutStatus });

    await renderPage();

    expect(await screen.findByText("Rainy Day Fund")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
  });

  it("reports a real failure as an error rather than rendering an empty goal", async () => {
    respondWith({ success: false, error: "Goal not found" }, 404);

    await renderPage();

    expect(
      await screen.findByText(/failed to load goal details/i)
    ).toBeInTheDocument();
    expect(screen.queryByText("Rainy Day Fund")).not.toBeInTheDocument();
  });

  it("treats a 200 with no `data` as a failure, not as an empty goal", async () => {
    // The old code fell through to assigning the envelope here, which is how
    // `goal.status.charAt(0)` came to throw. A broken contract is an error.
    respondWith({ success: true });

    await renderPage();

    expect(
      await screen.findByText(/failed to load goal details/i)
    ).toBeInTheDocument();
  });

  it("shows progress computed from the unwrapped goal, not from the envelope", async () => {
    respondWith({ success: true, data: goal() });

    await renderPage();

    await screen.findByText("Rainy Day Fund");
    // 2500 / 10000. Reading the envelope instead yields NaN%, which is exactly
    // what shipped everywhere the crash did not happen to land first.
    await waitFor(() => {
      expect(screen.getByText(/25(\.0)?%/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });

  it("says what is not set instead of inventing a date or an amount", async () => {
    respondWith({
      success: true,
      data: goal({ targetDate: null, targetAmount: 0, type: "custom" }),
    });
    await renderPage();
    await screen.findByText("Rainy Day Fund");
    expect(screen.getByText("No target date")).toBeInTheDocument();
    expect(screen.getAllByText("Not set")).toHaveLength(2);
    expect(screen.queryByText(/NaN|Invalid/)).not.toBeInTheDocument();
  });

  it.each([
    ["debt_payoff", "Debt Payoff"],
    ["investment", "Investment"],
    ["retirement", "Retirement"],
  ])("states the deadline of a %s goal", async (type, label) => {
    respondWith({
      success: true,
      data: goal({
        type,
        targetDate: "2020-01-01T00:00:00.000Z",
        monthlyContribution: 150,
        autoSaveEnabled: true,
        autoSaveAmount: 75,
      }),
    });
    await renderPage();
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.getByText("Past the target date")).toBeInTheDocument();
    expect(screen.getByText("$150")).toBeInTheDocument();
    expect(
      screen.getByText(/Planned: \$75\/month\. Move the money yourself/),
    ).toBeInTheDocument();
  });

  it("does not count down to a goal that is already complete", async () => {
    respondWith({
      success: true,
      data: goal({ status: "completed", autoSaveEnabled: false }),
    });
    await renderPage();
    await screen.findByText("Rainy Day Fund");
    expect(screen.queryByText(/days remaining/)).not.toBeInTheDocument();
    expect(screen.getByText("Not enabled")).toBeInTheDocument();
  });
});
