import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import NotificationCenter from "../NotificationCenter";
import { PushNotificationBanner } from "../PushNotificationBanner";
import PushNotificationToggle from "../PushNotificationToggle";

const mockUser = { id: "u-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));
const mockPush = {
  isSupported: true,
  isConfigured: true,
  permission: "default",
  isSubscribed: false,
  isLoading: false,
  error: null as string | null,
  subscribe: jest.fn(),
  unsubscribe: jest.fn(),
  requestPermission: jest.fn(),
};
jest.mock("@/hooks/useWebPushNotifications", () => ({
  __esModule: true,
  useWebPushNotifications: () => mockPush,
  default: () => mockPush,
}));

const URL = "http://localhost/api/notifications";

beforeEach(() => {
  mockPush.error = null;
  localStorage.clear();
});

it("keeps heading levels in order when the list is empty", async () => {
  server.use(
    rest.get(URL, (_req, res, ctx) =>
      res(ctx.json({ notifications: [], unreadCount: 0 })),
    ),
  );
  render(<NotificationCenter />);
  expect(
    await screen.findByRole("heading", { level: 2, name: "No notifications yet" }),
  ).toBeInTheDocument();
  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Filter notifications" }),
    "unread",
  );
  expect(screen.getByText("You have read everything.")).toBeInTheDocument();
});

it("uses a level-two heading when the list cannot be loaded", async () => {
  server.use(rest.get(URL, (_req, res, ctx) => res(ctx.status(500))));
  render(<NotificationCenter />);
  expect(
    await screen.findByRole("heading", {
      level: 2,
      name: "We could not load your notifications",
    }),
  ).toBeInTheDocument();
});

it("announces a push error in the banner without promising score alerts", () => {
  mockPush.error = "Permission was not given";
  render(<PushNotificationBanner />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Permission was not given",
  );
  expect(screen.queryByText(/score/i)).not.toBeInTheDocument();
});

it.each([
  [true, "status"],
  [false, "alert"],
])("announces the toggle's result (worked: %s)", async (worked, role) => {
  mockPush.subscribe.mockResolvedValue(worked);
  mockPush.requestPermission.mockResolvedValue(true);
  render(<PushNotificationToggle />);
  await act(async () => screen.getByRole("switch").click());
  expect(await screen.findByRole(role)).toBeInTheDocument();
});
