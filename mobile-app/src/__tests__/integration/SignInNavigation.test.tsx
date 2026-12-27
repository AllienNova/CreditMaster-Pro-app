/**
 * An auth request must never tear down the navigator.
 *
 * Found on an Android emulator: every sign-in succeeded at the server and the
 * app stayed on an empty login form. login() set the auth store's isLoading,
 * and the root layout drew nothing while isLoading was set, so each sign-in
 * unmounted the whole navigator; login.tsx then called router.replace("/")
 * before the navigator was back, which expo-router refuses ("Attempted to
 * navigate before mounting the Root Layout component"). The same unmount
 * wiped what had been typed whenever a password was wrong.
 *
 * The real router cannot run under this repo's Jest config (it needs
 * jest-expo's setup, which jest.config.js skips), so this renders the real
 * root layout and the real auth screens and store, with a navigator that
 * counts its mounts. The journey itself is checked on a device.
 */

import React from "react";
import { AppState, Text } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import RootLayout from "../../../app/_layout";
import { useAuthStore } from "../../store/authStore";

let mockScreen: "login" | "register" | "protected" = "login";
/** Where the app was opened; the screen being tested unless a test says otherwise. */
let mockSegments: string[] | null = null;
let mockNavigatorMounts = 0;
let mockNavigatorUnmounts = 0;

jest.mock("expo-router", () => {
  const mockReact = require("react");
  const router = { replace: jest.fn(), push: jest.fn(), back: jest.fn() };
  /** Stands in for the Stack: mounts the screen being tested, counting mounts. */
  function Navigator() {
    mockReact.useEffect(() => {
      mockNavigatorMounts += 1;
      return () => {
        mockNavigatorUnmounts += 1;
      };
    }, []);
    const screens = {
      login: require("../../../app/(auth)/login").default,
      register: require("../../../app/(auth)/register").default,
      protected: mockProtectedScreen,
    };
    return mockReact.createElement(screens[mockScreen]);
  }
  return {
    router,
    useRouter: () => router,
    useSegments: () => mockSegments ?? ["(auth)", mockScreen],
    Stack: Object.assign(Navigator, { Screen: () => null }),
    Link: "Link",
  };
});
jest.mock("../../services/supabase", () => ({
  supabase: {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: jest.fn(),
        listFactors: jest.fn(),
        challengeAndVerify: jest.fn(),
      },
    },
  },
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  getCurrentUser: jest.fn(),
}));
jest.mock("../../services/api/user", () => ({
  userProfileApi: { getProfile: jest.fn() },
}));
jest.mock("../../services/biometrics/biometricService", () => ({
  biometricService: {
    isBiometricEnabled: jest.fn(async () => false),
    authenticate: jest.fn(),
    onEnabledChange: () => () => undefined,
  },
}));
jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => undefined),
  hideAsync: jest.fn(async () => undefined),
}));

const { supabase, signIn, signUp, signOut, getCurrentUser } = jest.requireMock("../../services/supabase");
const { userProfileApi } = jest.requireMock("../../services/api/user");
const { router } = jest.requireMock("expo-router");

const USER = {
  id: "user-1",
  email: "owner@fynvita.test",
  user_metadata: { name: "Owner Test" },
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
};
const PROFILE = {
  id: "user-1",
  email: "owner@fynvita.test",
  firstName: "Owner",
  lastName: "Test",
  subscriptionTier: "free",
  onboardingCompleted: true,
  createdAt: "2026-10-01T00:00:00Z",
};
const aal = (currentLevel: string, nextLevel: string) => ({
  data: { currentLevel, nextLevel },
  error: null,
});

/** Each commit of the protected screen once signed out: was it already covered? */
let signedOutCommits: boolean[] = [];

/** A protected screen: account data, and a record of what each commit showed. */
function ProtectedScreen() {
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  // A layout effect runs on the commit itself, before anything is painted:
  // what it sees is what the frame shows.
  React.useLayoutEffect(() => {
    if (!signedIn) signedOutCommits.push(screen.queryByTestId("signed-out-cover") !== null);
  });
  return <Text>account balance</Text>;
}
// Read by the mocked navigator when it draws the protected screen.
const mockProtectedScreen = ProtectedScreen;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Lets the requests the store has in flight finish. */
const settle = () => act(() => Promise.resolve());

/** Launch signed out and let the session check finish. */
async function launch(on: "login" | "register" = "login") {
  mockScreen = on;
  render(<RootLayout />);
  await settle();
}

function typeCredentials(email: string, password: string) {
  fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), email);
  fireEvent.changeText(screen.getByPlaceholderText("Enter your password"), password);
}

function navigatorWasNeverReplaced() {
  expect(mockNavigatorMounts).toBe(1);
  expect(mockNavigatorUnmounts).toBe(0);
}

beforeEach(() => {
  signedOutCommits = [];
  mockSegments = null;
  mockNavigatorMounts = 0;
  mockNavigatorUnmounts = 0;
  // A device always returns a subscription; resetMocks strips React Native's
  // mock of its, and the app lock's cleanup would then throw on sign-in.
  jest
    .spyOn(AppState, "addEventListener")
    .mockReturnValue({ remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>);
  useAuthStore.setState({
    user: null,
    sessionCheck: "checking",
    isLoading: true,
    isAuthenticated: false,
    error: null,
    onboardingCompleted: false,
    mfaPending: false,
  });
  getCurrentUser.mockResolvedValue({ user: null, error: null });
  supabase.auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(aal("aal1", "aal1"));
  userProfileApi.getProfile.mockResolvedValue({ success: true, data: PROFILE });
});

describe("launch", () => {
  it("draws nothing until it knows whether a session was saved", async () => {
    const check = deferred<{ user: null; error: null }>();
    getCurrentUser.mockReturnValue(check.promise);

    render(<RootLayout />);
    expect(screen.toJSON()).toBeNull();

    await act(async () => {
      check.resolve({ user: null, error: null });
    });
    expect(screen.getByPlaceholderText("you@example.com")).toBeTruthy();
  });

  it("opens a protected link for a saved session, without first sending it to sign-in", async () => {
    mockScreen = "protected";
    mockSegments = ["trading", "paper"];
    const check = deferred<{ user: typeof USER; error: null }>();
    getCurrentUser.mockReturnValue(check.promise);

    render(<RootLayout />);
    await settle();
    expect(router.replace).not.toHaveBeenCalled();

    await act(async () => {
      check.resolve({ user: USER, error: null });
    });
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("account balance")).toBeTruthy();
    expect(screen.queryByTestId("signed-out-cover")).toBeNull();
    expect(mockNavigatorMounts).toBe(1);
  });

  it("offers a way to sign in when the saved session can never be read", async () => {
    mockScreen = "protected";
    mockSegments = ["(tabs)"];
    getCurrentUser.mockRejectedValue(new Error("keychain"));
    render(<RootLayout />);
    await settle();

    fireEvent.press(screen.getByText("Sign in again"));
    await settle();

    expect(screen.queryByText("Can't reach Fynvita")).toBeNull();
    expect(router.replace).toHaveBeenCalledWith("/(auth)/login");
  });

  it("offers to try again, not sign-in, when it cannot tell whether a session was saved", async () => {
    mockScreen = "protected";
    mockSegments = ["trading", "paper"];
    getCurrentUser.mockResolvedValue({ user: null, error: new AuthRetryableFetchError("Network request failed", 0) });

    render(<RootLayout />);
    await settle();

    expect(screen.getByText("Can't reach Fynvita")).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    expect(mockNavigatorMounts).toBe(0);

    const retry = deferred<{ user: typeof USER; error: null }>();
    getCurrentUser.mockReturnValue(retry.promise);
    fireEvent.press(screen.getByText("Try again"));
    expect(screen.getByText("Checking…")).toBeTruthy();
    await act(async () => {
      retry.resolve({ user: USER, error: null });
    });

    expect(screen.getByText("account balance")).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("sends a protected link to sign-in once it is known there is no session", async () => {
    mockSegments = ["trading", "paper"];

    render(<RootLayout />);
    await settle();

    expect(router.replace).toHaveBeenCalledWith("/(auth)/login");
  });
});

describe("signing out", () => {
  it("covers the protected screen in the very commit that signs out, then leaves for sign-in", async () => {
    mockScreen = "protected";
    mockSegments = ["trading", "paper"];
    getCurrentUser.mockResolvedValue({ user: USER, error: null });
    signOut.mockResolvedValue({ error: null });
    render(<RootLayout />);
    await settle();
    expect(screen.getByText("account balance")).toBeTruthy();

    await act(async () => {
      await useAuthStore.getState().logout();
    });

    expect(signedOutCommits.length).toBeGreaterThan(0);
    expect(signedOutCommits.every(Boolean)).toBe(true);
    expect(router.replace).toHaveBeenCalledWith("/(auth)/login");
    navigatorWasNeverReplaced();
  });
});

describe("signing in", () => {
  it("keeps the form on screen while the password is checked, then goes back through the root", async () => {
    const answer = deferred<unknown>();
    signIn.mockReturnValue(answer.promise);

    await launch();
    typeCredentials("owner@fynvita.test", "correct horse");
    fireEvent.press(screen.getByText("Sign In"));

    expect(useAuthStore.getState().isLoading).toBe(true);
    expect(screen.getByDisplayValue("owner@fynvita.test")).toBeTruthy();

    await act(async () => {
      answer.resolve({ data: { user: USER, session: {} }, error: null });
    });
    expect(router.replace).toHaveBeenCalledWith("/");
    navigatorWasNeverReplaced();
  });

  it("keeps what was typed when the password is refused, and says why", async () => {
    signIn.mockResolvedValue({
      data: { user: null, session: null },
      error: new Error("Invalid login credentials"),
    });

    await launch();
    typeCredentials("owner@fynvita.test", "wrong");
    await act(async () => {
      fireEvent.press(screen.getByText("Sign In"));
    });

    expect(screen.getByText("Invalid login credentials")).toBeTruthy();
    expect(screen.getByDisplayValue("owner@fynvita.test")).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    navigatorWasNeverReplaced();
  });

  it("asks for the authenticator code, then goes back through the root once it is accepted", async () => {
    signIn.mockResolvedValue({ data: { user: USER, session: {} }, error: null });
    supabase.auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(aal("aal1", "aal2"));

    await launch();
    typeCredentials("owner@fynvita.test", "correct horse");
    await act(async () => {
      fireEvent.press(screen.getByText("Sign In"));
    });
    expect(router.replace).not.toHaveBeenCalled();

    supabase.auth.mfa.listFactors.mockResolvedValue({
      data: { totp: [{ id: "factor-1", status: "verified" }] },
      error: null,
    });
    supabase.auth.mfa.challengeAndVerify.mockResolvedValue({ error: null });
    supabase.auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(aal("aal2", "aal2"));
    getCurrentUser.mockResolvedValue({ user: USER, error: null });
    fireEvent.changeText(screen.getByLabelText("Verification code"), "123456");
    await act(async () => {
      fireEvent.press(screen.getByText("Verify"));
    });

    expect(router.replace).toHaveBeenCalledWith("/");
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    navigatorWasNeverReplaced();
  });
});

describe("creating an account", () => {
  it("goes back through the root once the account exists", async () => {
    signUp.mockResolvedValue({ data: { user: USER, session: {} }, error: null });

    await launch("register");
    fireEvent.changeText(screen.getByPlaceholderText("John Doe"), "Owner Test");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "owner@fynvita.test");
    fireEvent.changeText(screen.getByPlaceholderText("At least 8 characters"), "correct horse battery");
    fireEvent.changeText(screen.getByPlaceholderText("Confirm your password"), "correct horse battery");
    await act(async () => {
      fireEvent.press(screen.getAllByText("Create Account").at(-1)!);
    });

    expect(signUp).toHaveBeenCalledWith("owner@fynvita.test", "correct horse battery", "Owner Test");
    expect(router.replace).toHaveBeenCalledWith("/");
    navigatorWasNeverReplaced();
  });
});
