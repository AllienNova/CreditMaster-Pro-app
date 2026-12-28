import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { Notification } from "@/lib/notifications/notification-service";
import NotificationItem from "../NotificationItem";

const base = {
  id: "n-1",
  userId: "u-1",
  type: "system",
  title: "Letter saved",
  message: "Your draft is saved.",
  createdAt: new Date("2026-06-01T00:00:00Z"),
} as unknown as Notification;

it("says in words that a notification is unread", () => {
  const props = { onMarkAsRead: jest.fn(), onDelete: jest.fn() };
  const { rerender } = render(
    <NotificationItem notification={{ ...base, read: false }} {...props} />,
  );
  expect(screen.getByText("(unread)")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();

  rerender(
    <NotificationItem notification={{ ...base, read: true }} {...props} />,
  );
  expect(screen.queryByText("(unread)")).not.toBeInTheDocument();
});
