/**
 * The app lock must cover signed-in content until the device confirms the
 * user, keep the app underneath mounted, and stay out of the way when off.
 */
import React from "react";
import { AppState, type AppStateStatus, Text } from "react-native";
import { render, act, waitFor, fireEvent, screen } from "@testing-library/react-native";

let mockEnabled = true;
let mockAuthResult = { success: false };
let mockAuthCalls = 0;
let mockLogouts = 0;
let mockAuthenticated = true;
let mockSigningOut = false;
/** How the lock setting is read; a test may hold the answer back. */
let mockReadEnabled = async () => mockEnabled;
/** What the settings screen notifies when it saves the lock setting. */
let mockEnabledListener: ((on: boolean) => void) | null = null;

jest.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
jest.mock("../../services/biometrics/biometricService", () => ({
  biometricService: {
    isBiometricEnabled: () => mockReadEnabled(),
    authenticate: async () => {
      mockAuthCalls += 1;
      return mockAuthResult;
    },
    onEnabledChange: (listener: (on: boolean) => void) => {
      mockEnabledListener = listener;
      return () => {
        mockEnabledListener = null;
      };
    },
  },
}));
jest.mock("../../store/authStore", () => ({
  useAuthStore: (sel: (s: unknown) => unknown) =>
    sel({
      isAuthenticated: mockAuthenticated,
      isLoading: mockSigningOut,
      logout: async () => {
        mockLogouts += 1;
      },
    }),
}));

import { BiometricGate } from "../BiometricGate";

function App() {
  return <Text>account balance</Text>;
}

/** The AppState handlers the gate registers, to move the app in and out of the background. */
let appStateHandlers: ((next: AppStateStatus) => void)[] = [];
const moveApp = (next: AppStateStatus) => act(() => appStateHandlers.forEach((h) => h(next)));

describe("BiometricGate", () => {
  beforeEach(() => {
    mockEnabled = true;
    mockAuthResult = { success: false };
    mockAuthCalls = 0;
    mockLogouts = 0;
    mockAuthenticated = true;
    mockSigningOut = false;
    mockReadEnabled = async () => mockEnabled;
    mockEnabledListener = null;
    appStateHandlers = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      appStateHandlers = [...appStateHandlers, handler as (next: AppStateStatus) => void];
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
  });

  it("covers the first commit a sign-in lands, before any effect has run", async () => {
    mockAuthenticated = false;
    let recording = false;
    const commits: boolean[] = [];
    function Probe() {
      // Runs on the commit itself, before paint and before passive effects.
      React.useLayoutEffect(() => {
        if (recording) commits.push(screen.queryByText("account balance") === null);
      });
      return <App />;
    }
    const { rerender } = render(
      <BiometricGate>
        <Probe />
      </BiometricGate>,
    );
    await act(() => Promise.resolve());

    mockReadEnabled = () => new Promise<boolean>(() => undefined);
    mockAuthenticated = true;
    recording = true;
    rerender(
      <BiometricGate>
        <Probe />
      </BiometricGate>,
    );

    expect(commits[0]).toBe(true);
  });

  // A sign-in reaches the gate already mounted, so it cannot rely on its
  // first render to start covered, as a launch does.
  it("covers the app on the render a sign-in lands, before the lock setting is read", async () => {
    mockAuthenticated = false;
    const { rerender, queryByText } = render(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    await act(() => Promise.resolve());
    expect(queryByText("account balance")).toBeTruthy();

    let answer!: (on: boolean) => void;
    mockReadEnabled = () =>
      new Promise<boolean>((resolve) => {
        answer = resolve;
      });
    mockAuthenticated = true;
    rerender(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    // Hidden behind the cover while the setting is still being read.
    expect(queryByText("account balance")).toBeNull();
    expect(queryByText("account balance", { includeHiddenElements: true })).toBeTruthy();

    await act(async () => {
      answer(false);
    });
    expect(queryByText("account balance")).toBeTruthy();
    expect(mockAuthCalls).toBe(0);
  });

  it("locks on launch when enabled, keeping the app mounted underneath", async () => {
    const { findByText, getByText } = render(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    expect(await findByText("Fynvita is locked")).toBeTruthy();
    // Still mounted: unsaved state in screens survives the lock.
    // (Hidden from screen readers by the modal lock, but still mounted.)
    expect(getByText("account balance", { includeHiddenElements: true })).toBeTruthy();
    expect(mockAuthCalls).toBe(1);
  });

  it("unlocks after a successful biometric check", async () => {
    mockAuthResult = { success: true };
    const { queryByText } = render(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    await waitFor(() => expect(queryByText("Fynvita is locked")).toBeNull());
    expect(mockAuthCalls).toBe(1);
  });

  it("does nothing when the lock is off", async () => {
    mockEnabled = false;
    const { queryByText } = render(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    await act(async () => {});
    expect(queryByText("Fynvita is locked")).toBeNull();
    expect(mockAuthCalls).toBe(0);
  });

  it("always offers a way out", async () => {
    const { findByText } = render(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    fireEvent.press(await findByText("Sign out"));
    expect(mockLogouts).toBe(1);
  });

  // Lowering the lock before the sign-out finished showed the account to
  // whoever was holding the phone, for as long as the request took.
  it("keeps the lock up while signing out, and draws none once signed out", async () => {
    const { findByText, getByText, queryByText, rerender } = render(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    fireEvent.press(await findByText("Sign out"));

    expect(getByText("Fynvita is locked")).toBeTruthy();
    expect(queryByText("account balance")).toBeNull();

    mockSigningOut = true;
    rerender(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    expect(getByText("Signing out…")).toBeTruthy();
    expect(queryByText("account balance")).toBeNull();

    mockSigningOut = false;
    mockAuthenticated = false;
    rerender(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    await act(() => Promise.resolve());
    expect(queryByText("Fynvita is locked")).toBeNull();
  });

  it("covers the first trip to the background after the lock is turned on", async () => {
    mockEnabled = false;
    const { queryByText } = render(
      <BiometricGate>
        <App />
      </BiometricGate>,
    );
    await act(() => Promise.resolve());
    expect(queryByText("account balance")).toBeTruthy();

    // The settings screen saves the setting and the service says so.
    mockEnabled = true;
    act(() => mockEnabledListener?.(true));
    moveApp("background");

    expect(queryByText("account balance")).toBeNull();
    expect(queryByText("account balance", { includeHiddenElements: true })).toBeTruthy();
  });
});
