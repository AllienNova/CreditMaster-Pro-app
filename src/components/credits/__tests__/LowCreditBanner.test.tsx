/**
 * Low-credit banner — nested-envelope regression coverage.
 *
 * `/api/credits/balance` answers `{ balance: {...}, usage: {...} }`. This
 * component read `subscriptionAllowance`, `purchasedCredits` and
 * `creditBalance` off the TOP level, where none of them exist. The arithmetic
 * then did the rest quietly:
 *
 *   undefined + undefined === NaN
 *   NaN > 0                === false      -> remainingPercent = 100 (the default)
 *   100 < 20               === false      -> banner never rendered
 *
 * No crash, no console error, no empty state — a warning that had never once
 * been shown to a user running out of credits. Its sibling `CreditBalance`
 * had already been fixed for the same endpoint and left a validated reader
 * behind; this component was not updated with it.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import LowCreditBanner from "../LowCreditBanner";

const BALANCE = "http://localhost/api/credits/balance";
const DISMISS_KEY = "fynvita_low_credit_dismissed";

function balance(over: Record<string, unknown> = {}) {
  return {
    balance: {
      creditBalance: 10,
      subscriptionAllowance: 100,
      purchasedCredits: 0,
      usedThisPeriod: 90,
      periodEnd: "2026-10-01T00:00:00.000Z",
      ...over,
    },
    usage: { thisMonth: 90, total: 90 },
  };
}

function respondWith(body: unknown, status = 200) {
  server.use(
    rest.get(BALANCE, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json(body as Record<string, unknown>))
    )
  );
}

const banner = () => screen.queryByText(/running low on credits/i);

describe("LowCreditBanner", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("warns when the remaining balance is under the threshold", async () => {
    respondWith(balance()); // 10 of 100 = 10%

    render(<LowCreditBanner />);

    expect(await screen.findByText(/running low on credits/i)).toBeInTheDocument();
    expect(screen.getByText(/10/)).toBeInTheDocument();
  });

  it("measures against everything the period held, spent purchases included", async () => {
    // A 1,000 allowance and a 5,000 pack, 5,000 spent: 1,000 left of 6,000 is
    // 17%. Dividing by the allowance plus the purchased credits LEFT
    // (1,000 + 1,000) read 50% and never warned.
    respondWith(
      balance({
        creditBalance: 1000,
        subscriptionAllowance: 1000,
        purchasedCredits: 1000,
        usedThisPeriod: 5000,
      })
    );

    render(<LowCreditBanner />);

    expect(await screen.findByText(/running low on credits/i)).toBeInTheDocument();
  });

  it("stays hidden while purchased credits keep the balance up", async () => {
    // 400 left of 1,400: 29%.
    respondWith(
      balance({
        creditBalance: 400,
        subscriptionAllowance: 1000,
        purchasedCredits: 400,
        usedThisPeriod: 1000,
      })
    );

    render(<LowCreditBanner />);

    await waitFor(() => expect(banner()).not.toBeInTheDocument());
  });

  it("stays hidden with plenty of credits left", async () => {
    respondWith(balance({ creditBalance: 80, usedThisPeriod: 20 })); // 80 of 100

    render(<LowCreditBanner />);

    await waitFor(() => expect(banner()).not.toBeInTheDocument());
  });

  it("stays hidden when the payload is not the shape it expects", async () => {
    // The old flat shape. Reading it produced NaN and silently suppressed the
    // banner; rejecting it produces the same screen, but for a stated reason.
    respondWith({ creditBalance: 1, subscriptionAllowance: 100, purchasedCredits: 0 });

    render(<LowCreditBanner />);

    await waitFor(() => expect(banner()).not.toBeInTheDocument());
  });

  it("stays hidden when the request fails", async () => {
    respondWith({ error: "nope" }, 500);

    render(<LowCreditBanner />);

    await waitFor(() => expect(banner()).not.toBeInTheDocument());
  });

  it("stays hidden while a recent dismissal is still in force", async () => {
    localStorage.setItem(DISMISS_KEY, Date.now().toString());
    respondWith(balance());

    render(<LowCreditBanner />);

    await waitFor(() => expect(banner()).not.toBeInTheDocument());
  });

  it("warns again once an old dismissal has expired", async () => {
    const twoDaysAgo = Date.now() - 48 * 60 * 60 * 1000;
    localStorage.setItem(DISMISS_KEY, twoDaysAgo.toString());
    respondWith(balance());

    render(<LowCreditBanner />);

    expect(await screen.findByText(/running low on credits/i)).toBeInTheDocument();
  });
});
