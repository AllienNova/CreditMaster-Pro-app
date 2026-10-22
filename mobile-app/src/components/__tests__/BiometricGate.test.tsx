/**
 * The app lock must cover signed-in content until the device confirms the
 * user, keep the app underneath mounted, and stay out of the way when off.
 */
import React from "react";
import { Text } from "react-native";
import { render, act, waitFor, fireEvent } from "@testing-library/react-native";

let mockEnabled = true;
let mockAuthResult = { success: false };
let mockAuthCalls = 0;
let mockLogouts = 0;

jest.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
jest.mock("../../services/biometrics/biometricService", () => ({
  biometricService: {
    isBiometricEnabled: async () => mockEnabled,
    authenticate: async () => {
      mockAuthCalls += 1;
      return mockAuthResult;
    },
  },
}));
jest.mock("../../store/authStore", () => ({
  useAuthStore: (sel: (s: unknown) => unknown) =>
    sel({
      isAuthenticated: true,
      logout: async () => {
        mockLogouts += 1;
      },
    }),
}));

import { BiometricGate } from "../BiometricGate";

function App() {
  return <Text>account balance</Text>;
}

describe("BiometricGate", () => {
  beforeEach(() => {
    mockEnabled = true;
    mockAuthResult = { success: false };
    mockAuthCalls = 0;
    mockLogouts = 0;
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
});
