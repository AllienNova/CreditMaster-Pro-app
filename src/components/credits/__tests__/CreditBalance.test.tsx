/**
 * CreditBalance: the usage figures measure against everything the period held.
 *
 * The bar divided by the allowance plus the purchased credits. Once purchased
 * credits are a remaining balance (ADR-0017), that denominator shrinks as they
 * are spent: 5,000 used read as "5,000 / 2,000". The period held what is left
 * plus what was used, from either bucket.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import CreditBalance, { creditsRemainingPercent } from "../CreditBalance";

const BALANCE = "http://localhost/api/credits/balance";

// A 1,000 allowance and a 5,000 pack; 5,000 spent this period.
const HEAVY_PERIOD = {
  creditBalance: 1000,
  subscriptionAllowance: 1000,
  purchasedCredits: 1000,
  usedThisPeriod: 5000,
  periodEnd: "2026-11-01T00:00:00.000Z",
};

function respondWith(balance: Record<string, unknown>) {
  server.use(
    rest.get(BALANCE, (_req, res, ctx) =>
      res(ctx.json({ balance, usage: { thisMonth: 5000, total: 5000 } }))
    )
  );
}

describe("creditsRemainingPercent", () => {
  it("divides what is left by what the period held", () => {
    expect(
      creditsRemainingPercent({ creditBalance: 1000, usedThisPeriod: 5000 })
    ).toBeCloseTo(16.667, 2);
  });

  it("is 100 when nothing was used", () => {
    expect(
      creditsRemainingPercent({ creditBalance: 500, usedThisPeriod: 0 })
    ).toBe(100);
  });

  it("is 0 when the period held nothing", () => {
    expect(
      creditsRemainingPercent({ creditBalance: 0, usedThisPeriod: 0 })
    ).toBe(0);
  });
});

describe("CreditBalance", () => {
  afterEach(cleanup);

  it("shows usage against everything the period held", async () => {
    respondWith(HEAVY_PERIOD);

    render(<CreditBalance compact={false} />);

    expect(await screen.findByText("5,000 / 6,000 used")).toBeInTheDocument();
    expect(screen.getByText("17% remaining")).toBeInTheDocument();
  });

  it("gives the same figures in the compact tooltip", async () => {
    respondWith(HEAVY_PERIOD);

    render(<CreditBalance />);

    const badge = await screen.findByText("1,000");
    fireEvent.mouseEnter(badge.parentElement as HTMLElement);

    expect(screen.getByText("5,000 / 6,000")).toBeInTheDocument();
    expect(screen.getByText("83% used")).toBeInTheDocument();
  });
});
