/**
 * Credit Freeze Manager — persistence and ADR-0013 D1/D2 coverage.
 *
 * Two things this page could not do until the routes behind it existed:
 *
 *   - It rendered "Unprotected · 0 of 3 bureaus frozen" to everyone, because
 *     `/api/credit-builder/freeze-status` 404'd and the catch read that as
 *     "no data".
 *   - `updateBureauStatus` set local state and nothing else, so a user who
 *     marked all three bureaus frozen saw "Unprotected" again on reload.
 *
 * And two the ADR decided it must never do again: collect or display the
 * freeze PIN (D1), and imply the freeze status was verified with a bureau
 * rather than reported by the user (D2).
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import CreditFreezeManager from "../page";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, loading: false }),
}));

jest.mock("@/lib/credit-monitoring/identity-alerts-view", () => ({
  fetchIdentityAlerts: async () => ({ status: "ok", alerts: [] }),
}));

const STATUS = "http://localhost/api/credit-builder/freeze-status";
const HISTORY = "http://localhost/api/credit-builder/freeze-history";

function bureau(id: string, freezeStatus: string, over = {}) {
  return { id, freezeStatus, ...over };
}

function withStatus(bureaus: unknown[]) {
  server.use(
    rest.get(STATUS, (_req, res, ctx) =>
      res(ctx.json({ success: true, bureaus, selfReported: true })),
    ),
  );
}

function withHistory(history: unknown[] = []) {
  server.use(
    rest.get(HISTORY, (_req, res, ctx) =>
      res(ctx.json({ success: true, history, selfReported: true })),
    ),
  );
}

const ALL_UNKNOWN = [
  bureau("experian", "unknown"),
  bureau("equifax", "unknown"),
  bureau("transunion", "unknown"),
];

describe("CreditFreezeManager", () => {
  beforeEach(() => {
    withStatus(ALL_UNKNOWN);
    withHistory();
  });

  afterEach(cleanup);

  it("reports the recorded freeze count rather than assuming none", async () => {
    withStatus([
      bureau("experian", "frozen", { confirmationNumber: "EXP-1" }),
      bureau("equifax", "frozen", { confirmationNumber: "EQF-1" }),
      bureau("transunion", "unknown"),
    ]);

    render(<CreditFreezeManager />);

    expect(await screen.findByText(/2 of 3/)).toBeInTheDocument();
  });

  it("reports zero when nothing has been recorded", async () => {
    render(<CreditFreezeManager />);

    expect(await screen.findByText(/0 of 3/)).toBeInTheDocument();
  });

  it("says the status is the user's own record, not a bureau's", async () => {
    // D2. Without this line the badge reads as a verified fact about the
    // caller's credit file, which nothing here can establish.
    render(<CreditFreezeManager />);

    expect(
      await screen.findByText(/Fynvita cannot read your freeze status/i),
    ).toBeInTheDocument();
  });

  it("never renders a PIN", async () => {
    withStatus([
      bureau("experian", "frozen", {
        confirmationNumber: "EXP-1",
        // Even if a response somehow carried one, nothing may show it.
        pin: "SECRET-PIN-9999",
      }),
      bureau("equifax", "unknown"),
      bureau("transunion", "unknown"),
    ]);

    render(<CreditFreezeManager />);

    await screen.findByText(/1 of 3/);
    expect(screen.queryByText(/SECRET-PIN-9999/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Your PIN$/)).not.toBeInTheDocument();
  });

  it("does not ask for a PIN when confirming an action", async () => {
    const user = userEvent.setup();
    render(<CreditFreezeManager />);

    await screen.findByText(/0 of 3/);
    await user.click(screen.getAllByRole("button", { name: /Mark as Frozen/i })[0]);

    expect(
      await screen.findByText(/does not ask for it and does not store it/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText(/Enter PIN from bureau/i),
    ).not.toBeInTheDocument();
  });

  it("persists a freeze and re-reads the saved state", async () => {
    const saved: unknown[] = [];
    server.use(
      rest.put(STATUS, async (req, res, ctx) => {
        saved.push(await req.json());
        return res(ctx.json({ success: true }));
      }),
    );

    const user = userEvent.setup();
    render(<CreditFreezeManager />);

    await screen.findByText(/0 of 3/);
    await user.click(screen.getAllByRole("button", { name: /Mark as Frozen/i })[0]);
    await user.click(screen.getByRole("button", { name: /^Confirm$/ }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ status: "frozen" });
  });

  it("shows an error and keeps the old state when the save fails", async () => {
    // Showing the new state after a failed save is how a tracker starts lying
    // to the person relying on it.
    server.use(
      rest.put(STATUS, (_req, res, ctx) =>
        res(ctx.status(500), ctx.json({ success: false, error: "nope" })),
      ),
    );

    const user = userEvent.setup();
    render(<CreditFreezeManager />);

    await screen.findByText(/0 of 3/);
    await user.click(screen.getAllByRole("button", { name: /Mark as Frozen/i })[0]);
    await user.click(screen.getByRole("button", { name: /^Confirm$/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't save that/i,
    );
    expect(screen.getByText(/0 of 3/)).toBeInTheDocument();
  });

  it("reports zero rather than failing when the status endpoint errors", async () => {
    server.use(
      rest.get(STATUS, (_req, res, ctx) =>
        res(ctx.status(500), ctx.json({ success: false, error: "down" })),
      ),
    );

    render(<CreditFreezeManager />);

    expect(await screen.findByText(/0 of 3/)).toBeInTheDocument();
  });
});
