/**
 * Dispute list — response-envelope regression coverage.
 *
 * `GET /api/disputes` answers `{ success, data: { items, total, page, … } }`.
 * This read `data.disputes`, a key it has never returned, so the list was
 * unconditionally empty and the component fell to its own "No disputes yet"
 * empty state. That is a legitimate-looking screen, which is why it survived:
 * a user with a dozen open disputes saw the same thing as a user with none.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import { ToastProvider } from "@/components/ui/Toast";
import DisputeList from "../DisputeList";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, loading: false }),
}));

const LIST = "http://localhost/api/disputes";

function dispute(over: Record<string, unknown> = {}) {
  return {
    id: "d-1",
    userId: "u-1",
    bureau: "experian",
    itemType: "Late Payment",
    itemDescription: "Reported 30 days late in March",
    reason: "Payment was made on time",
    status: "under_review",
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
    letterContent: "",
    ...over,
  };
}

/** `AIDisputeStrategy`, rendered per row, calls `useToast` and throws without one. */
function renderList() {
  return render(
    <ToastProvider>
      <DisputeList />
    </ToastProvider>
  );
}

function respondWith(body: unknown, status = 200) {
  server.use(
    rest.get(LIST, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json(body as Record<string, unknown>))
    )
  );
}

describe("DisputeList", () => {
  afterEach(cleanup);

  it("renders the items carried in the paginated envelope", async () => {
    respondWith({
      success: true,
      data: {
        items: [
          dispute(),
          dispute({
            id: "d-2",
            itemType: "Collection",
            itemDescription: "Medical collection opened in error",
          }),
        ],
        total: 2,
        page: 1,
        limit: 20,
        totalPages: 1,
      },
    });

    renderList();

    expect(
      await screen.findByText("Reported 30 days late in March")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Medical collection opened in error")
    ).toBeInTheDocument();
    expect(screen.queryByText("No disputes yet")).not.toBeInTheDocument();
  });

  it("shows the empty state only when there really are no items", async () => {
    respondWith({ success: true, data: { items: [], total: 0 } });

    renderList();

    expect(await screen.findByText("No disputes yet")).toBeInTheDocument();
  });

  it("does not mistake the envelope for the list", async () => {
    // Reading `.disputes` — or assigning the envelope wholesale — both end at
    // the same empty state, so assert on rendered content, not on absence.
    respondWith({ success: true, data: { items: [dispute()], total: 1 } });

    renderList();

    await screen.findByText("Reported 30 days late in March");
    expect(screen.queryByText("No disputes yet")).not.toBeInTheDocument();
  });

  it("falls back to an empty list when the envelope carries no items", async () => {
    respondWith({ success: true });

    renderList();

    expect(await screen.findByText("No disputes yet")).toBeInTheDocument();
  });

  it("surfaces a failed load as an error rather than as an empty list", async () => {
    respondWith({ success: false, error: "boom" }, 500);

    renderList();

    await waitFor(() =>
      expect(screen.getByText(/failed to fetch disputes/i)).toBeInTheDocument()
    );
  });
});
