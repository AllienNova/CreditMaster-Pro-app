/** admin/users: each person's real plan, filters that can match, no dead ends. */
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

const mockGet = jest.fn();
jest.mock("../../services/api/client", () => ({
  api: { get: (...a: unknown[]) => mockGet(...a) },
}));

import AdminUsersScreen from "../../../app/admin/users";

const user = (over: Record<string, unknown> = {}) => ({
  id: "u1",
  full_name: "Sam Rivera",
  email: "sam@fynvita.test",
  subscription_tier: "family-duo",
  subscription_status: "past_due",
  created_at: "2026-12-01T12:00:00.000Z",
  ...over,
});
const answer = (users: unknown[], totalPages = 1) => ({
  success: true,
  data: { users, total: users.length, page: 1, limit: 20, totalPages },
});
const lastQuery = () =>
  new URLSearchParams(
    String(mockGet.mock.calls[mockGet.mock.calls.length - 1][0]).split("?")[1],
  );

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockResolvedValue(answer([user()], 3));
});

it("shows the plan and billing state each row holds", async () => {
  mockGet.mockResolvedValue(
    answer([
      user(),
      user({
        id: "u2",
        full_name: null,
        email: null,
        subscription_tier: null,
        subscription_status: null,
      }),
    ]),
  );
  render(<AdminUsersScreen />);
  expect(await screen.findByText("Family duo")).toBeTruthy();
  expect(screen.getAllByText("Past due")).toHaveLength(2); // filter and badge
  expect(screen.getByText("Unnamed user")).toBeTruthy();
  expect(screen.getByText("Not recorded")).toBeTruthy();
  expect(screen.getByText("No subscription")).toBeTruthy();
  expect(screen.queryByText(/^(View|Email|Free)$/)).toBeNull();
});

it("sends a stored billing state and goes back to the first page", async () => {
  render(<AdminUsersScreen />);
  fireEvent.press(await screen.findByText("Next"));
  await waitFor(() => expect(lastQuery().get("page")).toBe("2"));
  await screen.findByText("Sam Rivera");
  fireEvent.press(screen.getByText("Canceled"));
  await waitFor(() => expect(lastQuery().get("status")).toBe("canceled"));
  expect(lastQuery().get("page")).toBe("1");
});

it("searches once typing stops", async () => {
  render(<AdminUsersScreen />);
  await screen.findByText("Sam Rivera");
  const before = mockGet.mock.calls.length;
  const box = screen.getByLabelText("Search by name or email");
  fireEvent.changeText(box, "s");
  fireEvent.changeText(box, "sam ");
  await waitFor(() => expect(lastQuery().get("search")).toBe("sam"));
  expect(mockGet.mock.calls.length - before).toBe(1);
  fireEvent.press(screen.getByLabelText("Clear search"));
  await waitFor(() => expect(lastQuery().get("search")).toBeNull());
});

it("drops an answer that arrives after a newer one", async () => {
  let late: (value: unknown) => void = () => {};
  mockGet.mockImplementation((path: string) =>
    path.includes("status=active")
      ? Promise.resolve(answer([user({ id: "u3", full_name: "Kit Moss" })]))
      : new Promise((resolve) => {
          late = resolve;
        }),
  );
  render(<AdminUsersScreen />);
  fireEvent.press(screen.getByText("Active"));
  expect(await screen.findByText("Kit Moss")).toBeTruthy();
  await act(async () => late(answer([user()])));
  expect(screen.getByText("Kit Moss")).toBeTruthy();
  expect(screen.queryByText("Sam Rivera")).toBeNull();
});

it("tells a failed read from an empty list, and retries", async () => {
  mockGet.mockResolvedValue({ success: false, error: { message: "boom" } });
  render(<AdminUsersScreen />);
  expect(await screen.findByText("Failed to load users")).toBeTruthy();
  mockGet.mockResolvedValue(answer([]));
  fireEvent.press(screen.getByText("Retry"));
  expect(await screen.findByText("No users found")).toBeTruthy();
});
