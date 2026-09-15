import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import NotificationsPage from "../page";

const mockPush = jest.fn();
const user = { id: "notification-owner" };
let mockUser = user;
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

const notification = {
  id: "notification-1",
  userId: user.id,
  type: "system",
  title: "Your document is ready",
  message: "Open your document to review the results.",
  read: false,
  createdAt: "2026-09-07T12:00:00.000Z",
};
const originalFetch = global.fetch;
const mockFetch = jest.fn();
const respond = (body: unknown, ok = true) => ({
  ok,
  json: async () => body,
});

beforeEach(() => {
  mockUser = user;
  mockFetch.mockReset();
  mockPush.mockReset();
  global.fetch = mockFetch;
});
afterEach(() => {
  global.fetch = originalFetch;
});

it("renders the persisted API message and total unread count", async () => {
  mockFetch.mockResolvedValue(
    respond({ notifications: [notification], unreadCount: 61 }),
  );
  render(<NotificationsPage />);
  expect(await screen.findByText(notification.message)).toBeInTheDocument();
  expect(screen.getByText("61 unread")).toBeInTheDocument();
  expect(
    screen.getByRole("combobox", { name: /filter notifications/i }),
  ).toBeInTheDocument();
});

it("persists mark-as-read and refreshes the server count", async () => {
  mockFetch
    .mockResolvedValueOnce(
      respond({ notifications: [notification], unreadCount: 61 }),
    )
    .mockResolvedValueOnce(respond({ success: true }))
    .mockResolvedValueOnce(
      respond({
        notifications: [{ ...notification, read: true }],
        unreadCount: 59,
      }),
    );
  render(<NotificationsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Mark as read" }));
  await waitFor(() =>
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/notifications",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          notificationId: notification.id,
          action: "mark_read",
        }),
      }),
    ),
  );
  expect(await screen.findByText("59 unread")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Mark as read" }),
  ).not.toBeInTheDocument();
});

it("refreshes unread totals after deleting an unread notification", async () => {
  mockFetch
    .mockResolvedValueOnce(
      respond({ notifications: [notification], unreadCount: 61 }),
    )
    .mockResolvedValueOnce(respond({ success: true }))
    .mockResolvedValueOnce(respond({ notifications: [], unreadCount: 60 }));
  render(<NotificationsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  expect(await screen.findByText("60 unread")).toBeInTheDocument();
  expect(screen.queryByText(notification.title)).not.toBeInTheDocument();
});

it("keeps an unread notification and exposes a failed write", async () => {
  mockFetch
    .mockResolvedValueOnce(
      respond({ notifications: [notification], unreadCount: 1 }),
    )
    .mockResolvedValueOnce(
      respond({ error: "Failed to update notification" }, false),
    );
  render(<NotificationsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Mark as read" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/failed/i);
  expect(
    screen.getByRole("button", { name: "Mark as read" }),
  ).toBeInTheDocument();
  expect(screen.getByText("1 unread")).toBeInTheDocument();
});

it("shows a retriable read failure without fabricating notifications", async () => {
  mockFetch.mockResolvedValue(
    respond({ error: "Database unavailable" }, false),
  );
  render(<NotificationsPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent(/failed/i);
  expect(
    screen.getByRole("button", { name: /try again/i }),
  ).toBeInTheDocument();
  expect(
    screen.queryByText(/Experian|678|secured card/i),
  ).not.toBeInTheDocument();
});

it("does not navigate after a successful write followed by a failed refresh", async () => {
  mockFetch
    .mockResolvedValueOnce(
      respond({
        notifications: [
          { ...notification, data: { documentId: "document-1" } },
        ],
        unreadCount: 1,
      }),
    )
    .mockResolvedValueOnce(respond({ success: true }))
    .mockResolvedValueOnce(respond({ error: "Database unavailable" }, false));
  render(<NotificationsPage />);
  fireEvent.click(
    await screen.findByRole("button", { name: /^Your document is ready/ }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Failed to load notifications",
  );
  expect(mockPush).not.toHaveBeenCalled();
});

it("discards a late refresh and navigation when the authenticated owner changes", async () => {
  let resolveRefresh!: (response: ReturnType<typeof respond>) => void;
  const pendingRefresh = new Promise<ReturnType<typeof respond>>((resolve) => {
    resolveRefresh = resolve;
  });
  mockFetch
    .mockResolvedValueOnce(
      respond({
        notifications: [
          { ...notification, data: { documentId: "document-1" } },
        ],
        unreadCount: 1,
      }),
    )
    .mockResolvedValueOnce(respond({ success: true }))
    .mockReturnValueOnce(pendingRefresh)
    .mockResolvedValueOnce(respond({ notifications: [], unreadCount: 0 }));
  const { rerender } = render(<NotificationsPage />);
  fireEvent.click(
    await screen.findByRole("button", { name: /^Your document is ready/ }),
  );
  await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(3));
  mockUser = { id: "another-owner" };
  rerender(<NotificationsPage />);
  await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(4));
  await act(async () => {
    resolveRefresh(
      respond({
        notifications: [{ ...notification, read: true }],
        unreadCount: 0,
      }),
    );
    await pendingRefresh;
  });
  expect(screen.queryByText(notification.title)).not.toBeInTheDocument();
  expect(mockPush).not.toHaveBeenCalled();
});
