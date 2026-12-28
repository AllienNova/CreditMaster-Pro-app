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

import { fireEvent, render, screen, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import DisputeList from "../DisputeList";

let mockUser: { id: string } | null = { id: "u-1" };
let mockAuthLoading = false;
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: mockAuthLoading }),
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

const renderList = () => render(<DisputeList />);

function respondWith(body: unknown, status = 200) {
  server.use(
    rest.get(LIST, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json(body as Record<string, unknown>))
    )
  );
}

describe("DisputeList", () => {
  afterEach(() => {
    cleanup();
    mockUser = { id: "u-1" };
    mockAuthLoading = false;
  });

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
      expect(screen.getByText(/your disputes could not be loaded/i)).toBeInTheDocument()
    );
  });

  it("loads again when asked after a failure", async () => {
    respondWith({ success: false }, 500);
    renderList();
    const retry = await screen.findByRole("button", { name: /try again/i });
    respondWith({ success: true, data: { items: [dispute()], total: 1 } });
    fireEvent.click(retry);
    expect(await screen.findByText("Reported 30 days late in March")).toBeInTheDocument();
  });

  it("narrows the list by what is typed", async () => {
    respondWith({
      success: true,
      data: { items: [dispute(), dispute({ id: "d-2", itemDescription: "Medical bill" })], total: 2 },
    });
    renderList();
    await screen.findByText("Medical bill");
    fireEvent.change(screen.getByLabelText("Search disputes"), { target: { value: "medical" } });
    expect(screen.queryByText("Reported 30 days late in March")).not.toBeInTheDocument();
    expect(screen.getByText("Medical bill")).toBeInTheDocument();
  });

  it("asks a signed-out visitor to log in", () => {
    mockUser = null;
    renderList();
    expect(screen.getByText(/log in to view your disputes/i)).toBeInTheDocument();
  });

  it("shows it is loading while the session is being checked", () => {
    mockAuthLoading = true;
    renderList();
    expect(screen.getByRole("status")).toHaveTextContent(/loading your disputes/i);
  });
});
