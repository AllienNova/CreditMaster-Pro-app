/**
 * The page showed invented zeros when its totals failed, an "empty" list when
 * the list failed, and a "potential savings" figure that is a flat 30% guess.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import SubscriptionsPage from "../page";

const mockUser = { id: "u-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock("@/components/ui/Toast", () => ({ useToast: () => mockToast }));

let mockOutcome = "cancelled";
jest.mock("@/components/financial/SubscriptionCancellationWizard", () => ({
  SubscriptionCancellationWizard: (props: {
    onComplete: (outcome: string) => void;
  }) => (
    <button type="button" onClick={() => props.onComplete(mockOutcome)}>
      Finish
    </button>
  ),
}));

const BASE = "http://localhost/api/financial/subscriptions";
const SUB = {
  id: "s-1",
  name: "Streaming",
  category: "entertainment",
  amount: 12,
  billingCycle: "monthly",
  status: "active",
  cancellationDifficulty: "easy",
  createdAt: "2026-01-01T00:00:00Z",
  lastBillingDate: "2026-05-01T00:00:00Z",
  nextBillingDate: "2026-06-01T00:00:00Z",
};
const INSIGHT = {
  type: "duplicate",
  title: "Two music services",
  description: "You pay for two.",
  potentialSavings: 77,
  recommendation: "Save $77 today",
  subscriptions: [],
};

function serve(over: { list?: number; stats?: number; subs?: object[] } = {}) {
  server.use(
    rest.get(BASE, (_req, res, ctx) =>
      res(
        ctx.status(over.list ?? 200),
        ctx.json({ subscriptions: over.subs ?? [SUB] }),
      ),
    ),
    rest.get(`${BASE}/stats`, (_req, res, ctx) =>
      res(
        ctx.status(over.stats ?? 200),
        ctx.json({
          stats: {
            totalMonthlySpend: 12,
            totalAnnualSpend: 144,
            activeCount: 1,
            cancelledCount: 0,
            pendingCancellation: 0,
            potentialSavings: 43,
            byCategory: {},
          },
        }),
      ),
    ),
    rest.get(`${BASE}/insights`, (_req, res, ctx) =>
      res(ctx.json({ insights: [INSIGHT] })),
    ),
  );
}

describe("SubscriptionsPage", () => {
  it("shows the user's own totals and no guessed savings", async () => {
    serve();
    render(<SubscriptionsPage />);

    expect(
      (await screen.findAllByText("Streaming")).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("Two music services")).toBeInTheDocument();
    expect(screen.queryByText(/savings/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/77|\$43/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /add subscription/i }),
    ).not.toBeInTheDocument();
  });

  it("says so when the list and totals fail, instead of showing zeros", async () => {
    serve({ list: 500, stats: 500 });
    render(<SubscriptionsPage />);

    expect(
      await screen.findByText("We could not load your subscriptions."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("We could not load your totals."),
    ).toBeInTheDocument();
    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();

    serve();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      (await screen.findAllByText("Streaming")).length,
    ).toBeGreaterThan(0);
  });

  it("treats a dropped connection as a failure", async () => {
    server.use(rest.get(BASE, (_req, res) => res.networkError("down")));
    render(<SubscriptionsPage />);
    expect(
      await screen.findByText("We could not load your subscriptions."),
    ).toBeInTheDocument();
  });

  it("points an empty list at the audit that reads real transactions", async () => {
    serve({ subs: [] });
    render(<SubscriptionsPage />);

    expect(
      await screen.findByRole("link", { name: "Open the subscription audit" }),
    ).toHaveAttribute("href", "/budgeting/subscriptions");

    const group = screen.getByRole("group", { name: "Filter subscriptions" });
    const active = within(group).getByRole("button", { name: /^active/i });
    await userEvent.click(active);
    await waitFor(() =>
      expect(active).toHaveAttribute("aria-pressed", "true"),
    );
    expect(
      screen.queryByRole("link", { name: "Open the subscription audit" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["cancelled", "success"],
    ["retained", "success"],
    ["pending", "info"],
    ["failed", "error"],
  ] as const)("reports a %s attempt", async (outcome, kind) => {
    mockOutcome = outcome;
    serve();
    render(<SubscriptionsPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel Streaming" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(mockToast[kind]).toHaveBeenCalled());
  });
});
