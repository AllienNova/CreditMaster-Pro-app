/**
 * The first and last onboarding screens: the welcome slides promise nothing the
 * app cannot do, and "You're set up" waits for the server.
 */
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

const mockReplace = jest.fn();
jest.mock("expo-router", () => {
  const router = { replace: (...a: unknown[]) => mockReplace(...a), push: jest.fn(), back: jest.fn() };
  return { router, useRouter: () => router };
});

const mockComplete = jest.fn();
// One identity across renders, as the real store gives.
const mockCompleteOnboarding = (...a: unknown[]) => mockComplete(...a);
let mockSignedIn = false;
jest.mock("../../store/authStore", () => ({
  useAuthStore: (select?: (s: unknown) => unknown) => {
    const state = {
      isAuthenticated: mockSignedIn,
      completeOnboarding: mockCompleteOnboarding,
    };
    return select ? select(state) : state;
  },
}));

import WelcomeScreen from "../../../app/onboarding/index";
import CompleteScreen from "../../../app/onboarding/complete";

beforeEach(() => {
  mockSignedIn = false;
});

describe("welcome slides", () => {
  it("makes no claim about scores, savings, scans or encryption levels", () => {
    render(<WelcomeScreen />);
    const text = JSON.stringify(screen.toJSON());
    expect(text).not.toMatch(/\$\d|256|bank-level|all 3 bureaus|boost|guarantee|AI scans/i);
    expect(text).toMatch(/can't get reports yet/);
  });

  it("walks to the end, announcing the page, then goes to sign-in", () => {
    render(<WelcomeScreen />);
    expect(screen.getByLabelText(/^Page 1 of 4/)).toBeTruthy();
    for (let i = 0; i < 3; i++) fireEvent.press(screen.getByText("Next"));
    expect(screen.getByLabelText(/^Page 4 of 4/)).toBeTruthy();
    expect(screen.getByLabelText(/Already have an account/)).toBeTruthy();
    fireEvent.press(screen.getByText("Get Started"));
    expect(mockReplace).toHaveBeenCalledWith("/(auth)/login");
  });

  it("sends someone already signed in back to the start, not to sign-in", () => {
    mockSignedIn = true;
    render(<WelcomeScreen />);
    fireEvent.press(screen.getByLabelText("Skip introduction"));
    expect(mockReplace).toHaveBeenCalledWith("/");
  });
});

describe("completion", () => {
  it("does not say setup is done until it is saved", async () => {
    let finish: () => void = () => undefined;
    mockComplete.mockReturnValue(new Promise<void>((done) => (finish = done)));
    render(<CompleteScreen />);
    expect(screen.getByText("Finishing your setup")).toBeTruthy();
    expect(screen.queryByText("You're set up")).toBeNull();
    expect(screen.getByLabelText("Go to dashboard").props.accessibilityState.disabled).toBe(true);

    await act(async () => finish());
    expect(screen.getByText("You're set up")).toBeTruthy();
    fireEvent.press(screen.getByText("Go to dashboard"));
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)");
  });

  it("says when it was not saved, and tries again", async () => {
    mockComplete.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(undefined);
    render(<CompleteScreen />);
    expect(await screen.findByText("Setup not finished")).toBeTruthy();
    expect(screen.queryByText("You're set up")).toBeNull();
    expect(screen.getByText("Go to dashboard anyway")).toBeTruthy();

    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(screen.getByText("You're set up")).toBeTruthy());
    expect(mockComplete).toHaveBeenCalledTimes(2);
  });

  it("opens a next step", async () => {
    mockComplete.mockResolvedValue(undefined);
    render(<CompleteScreen />);
    fireEvent.press(await screen.findByText("Draft a dispute letter"));
    expect(mockReplace).toHaveBeenCalledWith("/dispute/create");
  });
});
