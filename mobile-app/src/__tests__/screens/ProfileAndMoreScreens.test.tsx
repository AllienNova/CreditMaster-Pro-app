/** The Profile tab, the More tab and the profile help page. */
import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = {
    push: (...a: unknown[]) => mockPush(...a),
    replace: jest.fn(),
    back: jest.fn(),
  };
  return { router, useRouter: () => router, useFocusEffect: (run: () => void) => useEffect(run, [run]) };
});
const mockOpen = jest.fn();
jest.mock("../../utils/openExternalUrl", () => ({
  openExternalUrl: (...a: unknown[]) => mockOpen(...a),
}));
const mockLogout = jest.fn();
let mockUser: Record<string, string> | null;
jest.mock("../../store/authStore", () => ({
  useAuthStore: (select?: (s: unknown) => unknown) => {
    const state = { user: mockUser, logout: (...a: unknown[]) => mockLogout(...a) };
    return select ? select(state) : state;
  },
}));
const mockBilling = jest.fn();
const mockProfile = jest.fn();
jest.mock("../../services/api/user", () => ({
  subscriptionApi: { getBillingSettings: () => mockBilling() },
  userProfileApi: { getProfile: () => mockProfile() },
}));

import MoreScreen from "../../../app/(tabs)/more";
import ProfileScreen from "../../../app/(tabs)/profile";
import ProfileHelpScreen from "../../../app/profile/help";

const plan = (planId: string | null, planName: string | null) => ({
  success: true,
  data: { planId, planName },
});
let alert: jest.SpyInstance;
beforeEach(() => {
  mockUser = { id: "u1", name: "Ada", email: "ada@example.com", subscription_tier: "free" };
  mockOpen.mockResolvedValue(true);
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});

describe("profile tab", () => {
  it("names the plan billing gives, not the store's fallback tier", async () => {
    mockBilling.mockResolvedValue(plan("pro", "Pro"));
    render(<ProfileScreen />);
    expect(screen.getByText("Loading your plan…")).toBeTruthy();
    expect(await screen.findByText("Pro plan")).toBeTruthy();
    expect(screen.queryByText(/free/i)).toBeNull();
    expect(screen.queryByLabelText("See plans")).toBeNull();
  });

  it("offers plans to an account that really is on Free", async () => {
    mockBilling.mockResolvedValue(plan("free", "Free"));
    render(<ProfileScreen />);
    fireEvent.press(await screen.findByLabelText("See plans"));
    expect(mockPush).toHaveBeenCalledWith("/billing/subscription");
  });

  it("does not call an unread plan Free, and tries again", async () => {
    mockBilling.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce(plan("x", null));
    render(<ProfileScreen />);
    expect(await screen.findByText("Plan not available")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Try loading your plan again"));
    await waitFor(() => expect(mockBilling).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Plan not available")).toBeTruthy();
    expect(screen.queryByLabelText("Try loading your plan again")).toBeNull();
  });

  it("invents no name or email", async () => {
    mockUser = null;
    mockBilling.mockResolvedValue({ success: false });
    render(<ProfileScreen />);
    await screen.findByText("Plan not available");
    expect(screen.queryByText("User")).toBeNull();
    expect(screen.queryByText(/example\.com/)).toBeNull();
  });

  it("shows the photo on file, opens screens and web pages", async () => {
    mockUser = { ...mockUser, avatar_url: "https://cdn/a.png" };
    mockBilling.mockResolvedValue(plan("pro", "Pro"));
    render(<ProfileScreen />);
    await screen.findByText("Pro plan");
    expect(screen.getByLabelText("Your profile photo")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Edit Profile"));
    expect(mockPush).toHaveBeenCalledWith("/settings/profile");
    fireEvent.press(screen.getByRole("link", { name: "About" }));
    expect(mockOpen.mock.calls[0][0]).toMatch(/\/about$/);
    mockOpen.mockRejectedValueOnce(new Error("x"));
    fireEvent.press(screen.getByRole("link", { name: "Terms of Service" }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Could not open your browser", expect.any(String)));
  });

  it.each([
    ["leaves after signing out", () => mockLogout.mockResolvedValue(undefined), 1],
    ["stays when signing out fails", () => mockLogout.mockRejectedValue(new Error("x")), 0],
  ])("%s", async (_name, arrange, times) => {
    arrange();
    mockBilling.mockResolvedValue(plan("pro", "Pro"));
    render(<ProfileScreen />);
    await screen.findByText("Pro plan");
    fireEvent.press(screen.getByLabelText("Sign Out"));
    expect(mockLogout).not.toHaveBeenCalled();
    await act(async () => alert.mock.calls[0][2][1].onPress());
    expect(router.replace).toHaveBeenCalledTimes(times);
    expect(alert).toHaveBeenCalledTimes(times ? 1 : 2);
  });
});

describe("more tab", () => {
  const admin = () => screen.queryByLabelText(/^Admin/);

  it("opens and closes a group, and goes where an item says", async () => {
    mockProfile.mockResolvedValue({ data: { role: "user" } });
    render(<MoreScreen />);
    await act(async () => undefined);
    expect(screen.getByRole("header", { name: "All features" })).toBeTruthy();
    expect(admin()).toBeNull();
    const group = screen.getAllByRole("button")[0];
    expect(group.props.accessibilityLabel).toMatch(/, \d+ items?$/);
    fireEvent.press(group);
    expect(screen.getAllByRole("button")[0].props.accessibilityState.expanded).toBe(true);
    fireEvent.press(screen.getAllByRole("link")[0]);
    expect(mockPush).toHaveBeenCalled();
    fireEvent.press(screen.getAllByRole("button")[0]);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("shows the admin group to an admin only, and hides it when unsure", async () => {
    mockProfile.mockResolvedValue({ data: { role: "admin" } });
    const first = render(<MoreScreen />);
    await waitFor(() => expect(admin()).toBeTruthy());
    first.unmount();

    mockProfile.mockRejectedValue(new Error("offline"));
    const second = render(<MoreScreen />);
    await act(async () => undefined);
    expect(admin()).toBeNull();
    second.unmount();

    mockUser = null;
    render(<MoreScreen />);
    expect(admin()).toBeNull();
  });
});

describe("profile help", () => {
  it("lists no phone, chat, hours or encryption claim", () => {
    render(<ProfileHelpScreen />);
    expect(screen.queryByText(/chat|phone|hour|256|AM|YouTube/)).toBeNull();
  });

  it("opens one answer at a time", () => {
    render(<ProfileHelpScreen />);
    const q = () => screen.getByRole("button", { name: "Can Fynvita show my credit score?" });
    expect(q().props.accessibilityState.expanded).toBe(false);
    fireEvent.press(q());
    expect(screen.getByText(/^Not yet\. Fynvita cannot get scores/)).toBeTruthy();
    fireEvent.press(q());
    expect(screen.queryByText(/^Not yet/)).toBeNull();
  });

  it("opens the email app, or gives the address when it cannot", async () => {
    render(<ProfileHelpScreen />);
    fireEvent.press(screen.getByLabelText("Email support"));
    expect(mockOpen).toHaveBeenCalledWith("mailto:support@fynvita.com");
    mockOpen.mockRejectedValueOnce(new Error("no mail app"));
    fireEvent.press(screen.getByLabelText("Email support"));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith("Could not open your email app", "Write to support@fynvita.com"),
    );
    fireEvent.press(screen.getByText("Open the Help Center"));
    expect(mockPush).toHaveBeenCalledWith("/help");
  });
});
