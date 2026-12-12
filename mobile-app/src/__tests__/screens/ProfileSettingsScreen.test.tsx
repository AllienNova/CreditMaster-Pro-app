/**
 * Profile screen: the name a letter is signed with, the phone, and the mailing
 * address every letter carries as its return address, through the real auth
 * store and profile adapter down to the request they send (only the HTTP
 * client is mocked).
 *
 * It had no tests, and no address field: a dispute or goodwill letter is
 * signed with the profile's name and carries its address (ADR-0019), so a
 * mobile-only user had no way to give the one thing every letter needs.
 */

import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import ProfileSettingsScreen from "../../../app/settings/profile";
import { useAuthStore } from "../../store/authStore";
import type { User } from "../../types";

const mockPatch = jest.fn();
jest.mock("../../services/api/client", () => {
  const client = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: (...a: unknown[]) => mockPatch(...a),
    delete: jest.fn(),
  };
  return { __esModule: true, default: client, api: client };
});
jest.mock("../../services/supabase", () => ({
  supabase: {},
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  getCurrentUser: jest.fn(),
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));

const ADDRESS = "12 Analytical Row\nLondon, KY 40741";
const USER: User = {
  id: "user-1",
  email: "ada@example.com",
  name: "Ada Lovelace",
  phone: "+15550100",
  address: ADDRESS,
  subscription_tier: "free",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

let alerts: { title: string; message?: string }[];

beforeEach(() => {
  alerts = [];
  jest.spyOn(Alert, "alert").mockImplementation((title, message) => {
    alerts.push({ title, message });
  });
  mockPatch.mockResolvedValue({ success: true, data: {} });
  useAuthStore.setState({ user: USER });
});

function save() {
  fireEvent.press(screen.getByText("Save changes"));
}

it("shows the saved mailing address and says what it is for", () => {
  render(<ProfileSettingsScreen />);

  const field = screen.getByLabelText("Mailing address");
  expect(field.props.value).toBe(ADDRESS);
  expect(field.props.multiline).toBe(true);
  expect(
    screen.getByText(
      "Used as the return address on your goodwill and dispute letters, which are signed with the name above.",
    ),
  ).toBeTruthy();
});

// Only what changed is sent: resending the rest sent blanks for whatever the
// app had not read, and cleared it on the server.
it("saves the address alone when only it changed, its lines kept and its ends trimmed", async () => {
  render(<ProfileSettingsScreen />);

  fireEvent.changeText(screen.getByLabelText("Mailing address"), "  1 New Street\nNewtown, NT 00001 \n");
  save();

  await waitFor(() => expect(alerts).toEqual([{ title: "Saved", message: "Your profile has been updated." }]));
  expect(mockPatch).toHaveBeenCalledWith(
    "/profile",
    { address: "1 New Street\nNewtown, NT 00001" },
    { offlineSupport: false },
  );
  expect(useAuthStore.getState().user?.address).toBe("1 New Street\nNewtown, NT 00001");
  // The form shows what was saved.
  expect(screen.getByLabelText("Mailing address").props.value).toBe("1 New Street\nNewtown, NT 00001");
  // Saved, so nothing is left to save.
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Save changes" }).props.accessibilityState?.disabled).toBe(true),
  );
});

it("offers to save once only the address has changed", () => {
  render(<ProfileSettingsScreen />);
  const saveDisabled = () =>
    screen.getByRole("button", { name: "Save changes" }).props.accessibilityState?.disabled;
  expect(saveDisabled()).toBe(true);

  fireEvent.changeText(screen.getByLabelText("Mailing address"), `${ADDRESS}\nUnited States`);

  expect(saveDisabled()).toBe(false);
});

it("keeps what the user typed, and the saved profile, when the save fails", async () => {
  mockPatch.mockResolvedValue({ success: false, error: { code: "HTTP_500", message: "x" } });
  render(<ProfileSettingsScreen />);

  fireEvent.changeText(screen.getByLabelText("Mailing address"), "1 New Street");
  save();

  await waitFor(() =>
    expect(alerts).toEqual([
      { title: "Not saved", message: "We couldn't save your profile. Please try again." },
    ]),
  );
  expect(screen.getByLabelText("Mailing address").props.value).toBe("1 New Street");
  expect(useAuthStore.getState().user?.address).toBe(ADDRESS);
});

it("shows empty fields and offers no save while no one is signed in", () => {
  useAuthStore.setState({ user: null });
  render(<ProfileSettingsScreen />);

  expect(screen.getByLabelText("Full name").props.value).toBe("");
  expect(screen.getByLabelText("Phone").props.value).toBe("");
  expect(screen.getByLabelText("Mailing address").props.value).toBe("");
  expect(screen.getByRole("button", { name: "Save changes" }).props.accessibilityState?.disabled).toBe(true);
});

it("clears neither the phone nor the address when the profile was not read", async () => {
  // The store's fallback when GET /api/profile fails: the session's name only.
  useAuthStore.setState({ user: { ...USER, phone: undefined, address: undefined } });
  render(<ProfileSettingsScreen />);

  fireEvent.changeText(screen.getByLabelText("Full name"), "Ada King Lovelace");
  save();

  await waitFor(() => expect(alerts).toEqual([{ title: "Saved", message: "Your profile has been updated." }]));
  expect(mockPatch).toHaveBeenCalledWith(
    "/profile",
    { full_name: "Ada King Lovelace" },
    { offlineSupport: false },
  );
  // Nor on the device: what was never read stays unread, not blank.
  const user = useAuthStore.getState().user;
  expect(user?.phone).toBeUndefined();
  expect(user?.address).toBeUndefined();
});

it("does not count the spaces around a saved name, phone or address as a change", () => {
  useAuthStore.setState({
    user: { ...USER, name: " Ada Lovelace ", phone: " +15550100 ", address: ` ${ADDRESS} ` },
  });
  render(<ProfileSettingsScreen />);

  expect(screen.getByRole("button", { name: "Save changes" }).props.accessibilityState?.disabled).toBe(true);
});

it("starts the address empty for a profile without one", () => {
  useAuthStore.setState({ user: { ...USER, address: undefined } });
  render(<ProfileSettingsScreen />);

  expect(screen.getByLabelText("Mailing address").props.value).toBe("");
});

it("asks for a name, and saves nothing, when the name is cleared", async () => {
  render(<ProfileSettingsScreen />);

  fireEvent.changeText(screen.getByLabelText("Full name"), "   ");
  save();
  // Let a save the screen should never have started run its course.
  await act(async () => {});

  expect(alerts).toEqual([{ title: "Name required", message: "Please enter your name." }]);
  expect(mockPatch).not.toHaveBeenCalled();
  expect(useAuthStore.getState().user).toEqual(USER);
});

// A value the store learns replaces only a field the user has not edited.
it("keeps what the user is typing when the store learns other values", () => {
  render(<ProfileSettingsScreen />);
  fireEvent.changeText(screen.getByLabelText("Phone"), "+15550123");
  fireEvent.changeText(screen.getByLabelText("Mailing address"), "1 New Street");

  act(() => {
    useAuthStore.setState({ user: { ...USER, name: "Ada King", phone: "+15550199", address: "2 Other Street" } });
  });

  expect(screen.getByLabelText("Full name").props.value).toBe("Ada King");
  expect(screen.getByLabelText("Phone").props.value).toBe("+15550123");
  expect(screen.getByLabelText("Mailing address").props.value).toBe("1 New Street");
});
