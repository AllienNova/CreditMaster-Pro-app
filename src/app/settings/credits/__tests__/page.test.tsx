/**
 * Credits settings page — the three purchase controls.
 *
 * The page had no test, and two of its controls were broken in ways a test
 * would have caught on its first run:
 *
 *   - The add-on Subscribe button had no onClick. `/api/addons/subscribe` has
 *     existed all along; three priced bundles rendered and a click did nothing.
 *   - The credit-pack handler read `data.newBalance` from a route that answers
 *     `{checkoutUrl, sessionId}`, so the branch that announced a purchase could
 *     only ever have said "New balance: undefined" — with nothing bought.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`. setupTests installs a
 * node-fetch-backed global and MSW intercepts it, so a `global.fetch` jest.fn
 * is handed a Request object rather than the (url, init) the caller passed —
 * which makes every assertion on the URL silently miss.
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import CreditsSettingsPage from "../page";
import { OFFERED_ADDON_BUNDLES, CREDIT_PACKS } from "@/lib/credits/credit-costs";

jest.mock("@/components/credits/CreditBalance", () => ({
  __esModule: true,
  default: () => <div data-testid="credit-balance" />,
}));
jest.mock("@/components/credits/CreditUsageHistory", () => ({
  __esModule: true,
  default: () => <div data-testid="credit-usage-history" />,
}));

const SUBSCRIBE = "http://localhost/api/addons/subscribe";
const PURCHASE = "http://localhost/api/credits/purchase";
const HISTORY = "http://localhost/api/credits/history";

// jsdom allows neither `window.location` nor `location.href` to be redefined
// here (both throw "Cannot redefine property"), and setupTests deliberately
// leaves location alone. The redirect line itself is therefore not asserted;
// what is asserted is the branch taken — a checkout session shows no error, a
// response without one shows the error. That is the distinction the bug was.

function subscribeButtons() {
  return screen.getAllByRole("button", { name: /^Subscribe$/ });
}

function buyButtons() {
  return screen.getAllByRole("button", { name: /Buy Now/ });
}

beforeEach(() => {
  server.use(
    rest.get(HISTORY, (_req, res, ctx) => res(ctx.json({ transactions: [] }))),
  );
});

describe("CreditsSettingsPage", () => {
  describe("add-on bundles", () => {
    it("subscribes through /api/addons/subscribe with the bundle's own type", async () => {
      let sent: unknown = null;
      server.use(
        rest.post(SUBSCRIBE, async (req, res, ctx) => {
          sent = await req.json();
          return res(ctx.json({ subscriptionId: "sub_1", status: "active" }));
        }),
      );

      const user = userEvent.setup();
      render(<CreditsSettingsPage />);

      const buttons = subscribeButtons();
      expect(buttons).toHaveLength(OFFERED_ADDON_BUNDLES.length);
      await user.click(buttons[0]);

      await waitFor(() => {
        expect(sent).toEqual({ bundleType: OFFERED_ADDON_BUNDLES[0].type });
      });
    });

    it("confirms the subscription to the user", async () => {
      server.use(
        rest.post(SUBSCRIBE, (_req, res, ctx) =>
          res(ctx.json({ subscriptionId: "sub_1", status: "active" })),
        ),
      );

      const user = userEvent.setup();
      render(<CreditsSettingsPage />);
      await user.click(subscribeButtons()[0]);

      expect(await screen.findByText(/subscribed/i)).toBeInTheDocument();
    });

    it("reports the route's own error rather than a generic one", async () => {
      server.use(
        rest.post(SUBSCRIBE, (_req, res, ctx) =>
          res(ctx.status(400), ctx.json({ error: "Add-on bundle not found" })),
        ),
      );

      const user = userEvent.setup();
      render(<CreditsSettingsPage />);
      await user.click(subscribeButtons()[0]);

      expect(
        await screen.findByText("Add-on bundle not found"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/subscribed/i)).not.toBeInTheDocument();
    });

    it("does not claim success when the server fails without a message", async () => {
      server.use(rest.post(SUBSCRIBE, (_req, res, ctx) => res(ctx.status(500))));

      const user = userEvent.setup();
      render(<CreditsSettingsPage />);
      await user.click(subscribeButtons()[0]);

      expect(
        await screen.findByText("Subscription failed"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/subscribed/i)).not.toBeInTheDocument();
    });
  });

  describe("credit packs", () => {
    it("asks for a checkout session for the pack that was clicked", async () => {
      let sent: unknown = null;
      server.use(
        rest.post(PURCHASE, async (req, res, ctx) => {
          sent = await req.json();
          return res(
            ctx.json({
              checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_1",
              sessionId: "cs_test_1",
            }),
          );
        }),
      );

      const user = userEvent.setup();
      render(<CreditsSettingsPage />);
      await user.click(buyButtons()[0]);

      await waitFor(() => {
        expect(sent).toEqual({ packType: CREDIT_PACKS[0].type });
      });
      // A checkoutUrl came back, so the redirect branch ran and nothing failed.
      expect(
        screen.queryByText("Purchase could not be started"),
      ).not.toBeInTheDocument();
    });

    it("never announces a purchase when no checkout was created", async () => {
      server.use(
        rest.post(PURCHASE, (_req, res, ctx) =>
          res(ctx.json({ sessionId: "cs_test_1" })),
        ),
      );

      const user = userEvent.setup();
      render(<CreditsSettingsPage />);
      await user.click(buyButtons()[0]);

      expect(
        await screen.findByText("Purchase could not be started"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Added/)).not.toBeInTheDocument();
      expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
    });
  });
});
