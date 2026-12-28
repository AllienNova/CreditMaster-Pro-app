import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import NotificationSettings from "../page";
import ProfileSettings from "../../profile/page";

const mockUser = { id: "u-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));
jest.mock("@/components/notifications", () => ({
  PushNotificationToggle: () => null,
}));

const URL = "http://localhost/api/notifications/preferences";
const PREFS = {
  emailEnabled: true,
  pushEnabled: false,
  smsEnabled: false,
  channels: { score_change: true },
  quietHours: { enabled: false, start: "22:00", end: "07:00" },
};

function serve(put = 200) {
  server.use(
    rest.get(URL, (_req, res, ctx) => res(ctx.json({ preferences: PREFS }))),
    rest.put(URL, async (req, res, ctx) => {
      sent = await req.json();
      return res(ctx.status(put), ctx.json({}));
    }),
  );
}
let sent: unknown;

it("saves the switches and quiet hours that were changed", async () => {
  serve();
  render(<NotificationSettings />);
  await userEvent.click(await screen.findByRole("switch", { name: "Email" }));
  expect(screen.getByText(/With every channel off/)).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("switch", { name: "Credit score changes" }),
  );
  await userEvent.click(screen.getByRole("switch", { name: "Quiet hours" }));
  fireEvent.change(screen.getByLabelText("Quiet hours start"), {
    target: { value: "21:00" },
  });
  fireEvent.change(screen.getByLabelText("Quiet hours end"), {
    target: { value: "06:00" },
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Save preferences" }),
  );

  expect(
    await screen.findByText("Notification preferences saved."),
  ).toBeInTheDocument();
  expect(sent).toEqual({
    ...PREFS,
    emailEnabled: false,
    channels: { score_change: false },
    quietHours: { enabled: true, start: "21:00", end: "06:00" },
  });
});

it("keeps the change on screen when saving fails", async () => {
  serve(500);
  render(<NotificationSettings />);
  const email = await screen.findByRole("switch", { name: "Email" });
  await userEvent.click(email);
  await userEvent.click(
    screen.getByRole("button", { name: "Save preferences" }),
  );
  expect(await screen.findByText(/couldn't save/)).toBeInTheDocument();
  expect(email).toHaveAttribute("aria-checked", "false");
});

it("announces failed loads on both settings pages and retries", async () => {
  server.use(
    rest.get(URL, (_req, res, ctx) => res(ctx.status(500))),
    rest.get("http://localhost/api/profile", (_req, res, ctx) =>
      res(ctx.status(500)),
    ),
  );
  const { unmount } = render(<ProfileSettings />);
  expect(await screen.findByRole("alert")).toHaveTextContent("your profile");
  unmount();

  render(<NotificationSettings />);
  expect(await screen.findByRole("alert")).toHaveTextContent("preferences");
  serve();
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("switch", { name: "Email" }),
  ).toBeInTheDocument();
});
