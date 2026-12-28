/** A failed read used to look the same as having no freezes. */

import { fireEvent, render, screen } from "@testing-library/react";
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

const serve = (frozen: readonly string[]) =>
  server.use(
    rest.get(STATUS, (_req, res, ctx) =>
      res(
        ctx.json({
          bureaus: ["experian", "equifax", "transunion"].map((id) => ({
            id,
            freezeStatus: frozen.includes(id) ? "frozen" : "unknown",
          })),
        }),
      ),
    ),
  );

beforeEach(() => {
  server.use(
    rest.get(HISTORY, (_req, res, ctx) => res(ctx.json({ history: [] }))),
  );
});

it("says the count may be wrong, and recovers on retry", async () => {
  server.use(rest.get(STATUS, (_req, res, ctx) => res(ctx.status(500))));
  render(<CreditFreezeManager />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    /count below may be wrong/i,
  );
  serve(["experian", "equifax", "transunion"]);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(
    await screen.findByText("Frozen at all three bureaus"),
  ).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each([
  [[], "No freezes recorded"],
  [["experian"], "Frozen at some bureaus"],
])("describes %j as '%s'", async (frozen, text) => {
  serve(frozen);
  render(<CreditFreezeManager />);
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.queryByText("Unprotected")).toBeNull();
});
