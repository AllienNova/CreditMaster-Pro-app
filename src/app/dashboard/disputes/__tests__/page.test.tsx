/**
 * My Disputes — envelope + invented-data regression coverage.
 *
 * Two defects met here:
 *
 *   - the page read `data.disputes` from `GET /api/disputes`, which answers
 *     `{ success, data: { items, total, … } }`. On every successful load the
 *     list was empty.
 *   - both failure branches substituted four fabricated disputes naming real
 *     creditors — "Capital One late payment March 2023", "Medical collection
 *     ABC Collections", "Incorrect balance on Chase card". On a credit-repair
 *     product that is not placeholder copy; it tells a user they have filed
 *     disputes they have not filed.
 *
 * So the only two states this page could reach were "empty" and "invented".
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import UserDisputesPage from "../page";

const LIST = "http://localhost/api/disputes";

/** Strings that only ever existed in the deleted mock arrays. */
const INVENTED = [
  /Capital One late payment/i,
  /ABC Collections/i,
  /Unauthorized hard inquiry/i,
  /Incorrect balance on Chase card/i,
];

function dispute(over: Record<string, unknown> = {}) {
  return {
    id: "d-1",
    bureau: "experian",
    status: "sent",
    item_type: "Late Payment",
    item_description: "Reported late in March 2026",
    created_at: "2026-03-01T10:00:00Z",
    outcome: null,
    ...over,
  };
}

function respondWith(body: unknown, status = 200) {
  server.use(
    rest.get(LIST, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json(body as Record<string, unknown>))
    )
  );
}

function expectNothingInvented() {
  for (const pattern of INVENTED) {
    expect(screen.queryByText(pattern)).not.toBeInTheDocument();
  }
}

describe("My Disputes page", () => {
  afterEach(cleanup);

  it("renders the items carried in the paginated envelope", async () => {
    respondWith({
      success: true,
      data: {
        items: [
          dispute(),
          dispute({
            id: "d-2",
            bureau: "equifax",
            status: "resolved",
            item_type: "Collection",
            item_description: "Paid collection still showing",
            outcome: "removed",
          }),
        ],
        total: 2,
      },
    });

    render(<UserDisputesPage />);

    expect(
      await screen.findByText("Reported late in March 2026")
    ).toBeInTheDocument();
    expect(screen.getByText("Paid collection still showing")).toBeInTheDocument();
    expectNothingInvented();
  });

  it("shows an error and no disputes when the request fails", async () => {
    respondWith({ success: false, error: "boom" }, 500);

    render(<UserDisputesPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't load your disputes/i
    );
    expectNothingInvented();
  });

  it("shows an error and no disputes when the request throws", async () => {
    server.use(
      rest.get(LIST, (_req, res) => res.networkError("connection refused"))
    );

    render(<UserDisputesPage />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expectNothingInvented();
  });

  it("reports zero rather than inventing rows when the list is empty", async () => {
    respondWith({ success: true, data: { items: [], total: 0 } });

    render(<UserDisputesPage />);

    await waitFor(() => expect(screen.getByText("My Disputes")).toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expectNothingInvented();
  });

  it("does not treat the envelope itself as the list", async () => {
    respondWith({ success: true, data: { items: [dispute()], total: 1 } });

    render(<UserDisputesPage />);

    await screen.findByText("Reported late in March 2026");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
