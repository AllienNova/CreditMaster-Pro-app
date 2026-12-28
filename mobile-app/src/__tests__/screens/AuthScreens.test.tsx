/**
 * Sign-in, sign-up and password reset. The reset goes through the website,
 * because a link asked for in the app cannot be used anywhere.
 */
import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

const mockOpen = jest.fn();
jest.mock("../../utils/openExternalUrl", () => ({
  openExternalUrl: (...a: unknown[]) => mockOpen(...a),
}));

const mockAuth = {
  login: jest.fn(),
  register: jest.fn(),
  clearError: jest.fn(),
  verifyMfa: jest.fn(),
  cancelMfa: jest.fn(),
  isLoading: false,
  mfaPending: false,
  error: null as string | null,
};
jest.mock("../../store/authStore", () => ({ useAuthStore: () => mockAuth }));

import ForgotPasswordScreen from "../../../app/(auth)/forgot-password";
import LoginScreen from "../../../app/(auth)/login";
import RegisterScreen from "../../../app/(auth)/register";

let alert: jest.SpyInstance;
beforeEach(() => {
  Object.assign(mockAuth, { isLoading: false, mfaPending: false, error: null });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});

describe("password reset", () => {
  it("opens the website's reset page and says it did", async () => {
    mockOpen.mockResolvedValue(true);
    render(<ForgotPasswordScreen />);
    // Never confirms whether an address has an account.
    expect(screen.getByText(/If the address has an account/)).toBeTruthy();
    expect(screen.queryByText(/We've sent|Check Your Email/i)).toBeNull();

    fireEvent.press(screen.getByText("Continue in browser"));
    expect(await screen.findByText(/We opened the reset page/)).toBeTruthy();
    expect(mockOpen.mock.calls[0][0]).toMatch(/\/auth\/reset-password$/);
  });

  it.each([
    ["the browser fails", () => mockOpen.mockRejectedValueOnce(new Error("x"))],
    ["the address is refused", () => mockOpen.mockResolvedValueOnce(false)],
  ])("gives the address when %s, and lets the user try again", async (_n, arrange) => {
    arrange();
    render(<ForgotPasswordScreen />);
    fireEvent.press(screen.getByText("Continue in browser"));
    expect(await screen.findByRole("alert", { name: /auth\/reset-password/ })).toBeTruthy();

    mockOpen.mockResolvedValueOnce(true);
    fireEvent.press(screen.getByText("Open it again"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("goes back, and to sign-in", () => {
    render(<ForgotPasswordScreen />);
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(router.back).toHaveBeenCalled();
    fireEvent.press(screen.getByText("Back to sign in"));
    expect(router.replace).toHaveBeenCalledWith("/(auth)/login");
  });
});

describe("sign in", () => {
  const fill = () => {
    fireEvent.changeText(screen.getByLabelText("Email"), "ada@example.com");
    fireEvent.changeText(screen.getByLabelText("Password"), "a password");
  };

  it("asks for both fields before sending anything", () => {
    render(<LoginScreen />);
    fireEvent.press(screen.getByRole("button", { name: "Sign In" }));
    expect(screen.getByRole("alert", { name: /enter your email and password/ })).toBeTruthy();
    expect(mockAuth.login).not.toHaveBeenCalled();
    fill();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("signed in: %s, so it leaves %i time(s)", async (ok, times) => {
    mockAuth.login.mockResolvedValue(ok);
    render(<LoginScreen />);
    fill();
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "Sign In" })));
    expect(mockAuth.login).toHaveBeenCalledWith("ada@example.com", "a password");
    expect(router.replace).toHaveBeenCalledTimes(times);
  });

  it("is busy and cannot be pressed while signing in", () => {
    mockAuth.isLoading = true;
    render(<LoginScreen />);
    expect(screen.getByRole("button", { name: "Sign In" }).props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });
  });

  it("links to the password reset", () => {
    render(<LoginScreen />);
    fireEvent.press(screen.getByText("Forgot password?"));
    expect(router.push).toHaveBeenCalledWith("/(auth)/forgot-password");
  });

  describe("second step", () => {
    beforeEach(() => {
      mockAuth.mfaPending = true;
    });

    it("takes six digits only, and clears a wrong code", async () => {
      mockAuth.verifyMfa.mockResolvedValue(false);
      mockAuth.error = "That code is wrong";
      render(<LoginScreen />);
      expect(screen.getByRole("alert", { name: "That code is wrong" })).toBeTruthy();
      const button = () => screen.getByRole("button", { name: "Verify" });
      expect(button().props.accessibilityState.disabled).toBe(true);

      fireEvent.changeText(screen.getByLabelText("Verification code"), "12a3456789");
      await act(async () => fireEvent.press(button()));
      expect(mockAuth.verifyMfa).toHaveBeenCalledWith("123456");
      expect(router.replace).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Verification code").props.value).toBe("");
    });

    it("lets a right code in, and can be cancelled", async () => {
      mockAuth.verifyMfa.mockResolvedValue(true);
      render(<LoginScreen />);
      fireEvent.changeText(screen.getByLabelText("Verification code"), "123456");
      await act(async () => fireEvent.press(screen.getByText("Verify")));
      expect(router.replace).toHaveBeenCalledWith("/");
      fireEvent.press(screen.getByText("Cancel"));
      expect(mockAuth.cancelMfa).toHaveBeenCalled();
    });

    it("is busy while checking", () => {
      mockAuth.isLoading = true;
      render(<LoginScreen />);
      expect(screen.getByRole("button", { name: "Verify" }).props.accessibilityState.busy).toBe(true);
    });
  });
});

describe("sign up", () => {
  const fill = (password = "long enough", confirm = password) => {
    fireEvent.changeText(screen.getByLabelText("Full name"), "Ada Lovelace");
    fireEvent.changeText(screen.getByLabelText("Email"), "ada@example.com");
    fireEvent.changeText(screen.getByLabelText("Password"), password);
    fireEvent.changeText(screen.getByLabelText("Confirm password"), confirm);
  };
  const submit = () =>
    act(async () => fireEvent.press(screen.getByRole("button", { name: "Create Account" })));

  it.each([
    ["short", "short", /at least 8/],
    ["long enough", "something else", /do not match/],
  ])("refuses %s / %s", async (password, confirm, message) => {
    render(<RegisterScreen />);
    fill(password, confirm);
    await submit();
    expect(screen.getByRole("alert", { name: message })).toBeTruthy();
    expect(mockAuth.register).not.toHaveBeenCalled();
  });

  it("refuses blanks", async () => {
    render(<RegisterScreen />);
    await submit();
    expect(screen.getByRole("alert", { name: /all fields/ })).toBeTruthy();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("account made: %s, so it leaves %i time(s)", async (ok, times) => {
    mockAuth.register.mockResolvedValue(ok);
    render(<RegisterScreen />);
    fill();
    await submit();
    expect(mockAuth.register).toHaveBeenCalledWith("ada@example.com", "long enough", "Ada Lovelace");
    expect(router.replace).toHaveBeenCalledTimes(times);
  });

  it("is busy while creating", () => {
    mockAuth.isLoading = true;
    render(<RegisterScreen />);
    expect(screen.getByRole("button", { name: "Create Account" }).props.accessibilityState.busy).toBe(true);
  });

  it("opens the terms and the privacy policy, and says where they are if it cannot", async () => {
    mockOpen.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("x"));
    render(<RegisterScreen />);
    fireEvent.press(screen.getByRole("link", { name: "Read the Terms" }));
    expect(mockOpen.mock.calls[0][0]).toMatch(/\/terms$/);
    fireEvent.press(screen.getByRole("link", { name: "Read the Privacy Policy" }));
    expect(mockOpen.mock.calls[1][0]).toMatch(/\/privacy-policy$/);
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "Could not open your browser",
        expect.stringMatching(/privacy-policy/),
      ),
    );
  });
});
