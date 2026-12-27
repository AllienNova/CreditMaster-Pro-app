/**
 * Privacy & Security screen: consents, the data export and account deletion,
 * through the real privacy and user API modules down to the requests they
 * send (only the HTTP client is mocked).
 *
 * It had no tests. Consents shared one in-flight slot, so a switch was
 * re-enabled while its own save was still in flight; the export went to the
 * share sheet as one message, unguarded, which fails past Android's share
 * limit; and every deletion failure said "Nothing was removed", including an
 * erasure that removed all the data and kept only the sign-in.
 */

import React from "react";
import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import PrivacySettingsScreen from "../../../app/settings/privacy";

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock("../../services/api/client", () => {
  const client = {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  };
  return { __esModule: true, default: client, api: client };
});
jest.mock("../../services/offline-sync", () => ({ offlineSyncService: {} }));

const mockLogout = jest.fn();
jest.mock("../../store/authStore", () => ({
  useAuthStore: (select: (s: { logout: () => Promise<void> }) => unknown) =>
    select({ logout: () => mockLogout() }),
}));
jest.mock("../../hooks/useBiometricSetting", () => ({
  useBiometricSetting: () => ({
    loading: false,
    available: true,
    enabled: false,
    label: "Fingerprint",
    setEnabled: jest.fn(),
  }),
}));
jest.mock("../../utils/openExternalUrl", () => ({ openExternalUrl: jest.fn() }));

const mockWrite = jest.fn();
const mockDeleteFile = jest.fn();
jest.mock("expo-file-system", () => ({
  cacheDirectory: "file:///cache/",
  writeAsStringAsync: (...a: unknown[]) => mockWrite(...a),
  deleteAsync: (...a: unknown[]) => mockDeleteFile(...a),
}));
const mockCanShare = jest.fn();
const mockShare = jest.fn();
jest.mock("expo-sharing", () => ({
  isAvailableAsync: () => mockCanShare(),
  shareAsync: (...a: unknown[]) => mockShare(...a),
}));

const ok = (data: unknown) => ({ success: true, data });
const failed = (code: string, details?: Record<string, unknown>) => ({
  success: false,
  error: { code, message: "x", details },
});
// A button that turns disabled and back animates its opacity on timers; run
// them inside act, on fake timers, rather than letting them land after a test.
const settle = async () => {
  await act(() => Promise.resolve());
  act(() => jest.runAllTimers());
};
const FILE = /^file:\/\/\/cache\/fynvita-data-export-\d{4}-\d{2}-\d{2}\.json$/;

let alerts: { title: string; message?: string; buttons?: AlertButton[] }[];

function consentsAnswer(rows: unknown[] = []) {
  mockGet.mockImplementation(async (endpoint: string) =>
    endpoint === "/privacy/consent" ? ok({ consents: rows }) : failed("HTTP_404"),
  );
}

/** Opens the confirmation and presses its destructive button. */
async function deletePermanently() {
  fireEvent.press(screen.getByLabelText("Delete account"));
  const confirm = alerts.find((a) => a.title === "Delete your account?");
  const destroy = confirm?.buttons?.find((b) => b.text === "Delete permanently");
  await act(async () => {
    await destroy?.onPress?.();
  });
  act(() => jest.runAllTimers());
}

beforeEach(() => {
  jest.useFakeTimers();
  alerts = [];
  jest.spyOn(Alert, "alert").mockImplementation((title, message, buttons) => {
    alerts.push({ title, message, buttons });
  });
  consentsAnswer();
  mockLogout.mockResolvedValue(undefined);
  mockCanShare.mockResolvedValue(true);
  mockWrite.mockResolvedValue(undefined);
  mockShare.mockResolvedValue(undefined);
  mockDeleteFile.mockResolvedValue(undefined);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("consents", () => {
  it("shows the server's latest consent per type, off by default", async () => {
    consentsAnswer([
      { consentType: "analytics", granted: true, timestamp: "2026-10-02" },
      { consentType: "analytics", granted: false, timestamp: "2026-10-01" },
    ]);
    render(<PrivacySettingsScreen />);

    expect((await screen.findByLabelText("Product analytics")).props.value).toBe(true);
    expect(screen.getByLabelText("Share data with partners").props.value).toBe(false);
  });

  it("records a toggle, never queued for later", async () => {
    mockPost.mockResolvedValue(ok({ consentType: "ai_processing", granted: true }));
    render(<PrivacySettingsScreen />);

    fireEvent(await screen.findByLabelText("AI-powered insights"), "valueChange", true);
    await settle();

    expect(mockPost).toHaveBeenCalledWith(
      "/privacy/consent",
      { consentType: "ai_processing", granted: true },
      { offlineSupport: false },
    );
    expect(screen.getByLabelText("AI-powered insights").props.value).toBe(true);
    expect(alerts).toEqual([]);
  });

  it("rolls a toggle back and says so when it is not saved", async () => {
    mockPost.mockResolvedValue(failed("HTTP_500"));
    render(<PrivacySettingsScreen />);

    fireEvent(await screen.findByLabelText("Product news & offers"), "valueChange", true);
    await settle();

    expect(screen.getByLabelText("Product news & offers").props.value).toBe(false);
    expect(alerts.map((a) => a.title)).toEqual(["Not saved"]);
  });

  it("keeps a switch disabled until its own save ends, whatever the others do", async () => {
    const release = new Map<string, () => void>();
    mockPost.mockImplementation(
      (_endpoint: string, body: { consentType: string }) =>
        new Promise((done) => release.set(body.consentType, () => done(ok(body)))),
    );
    render(<PrivacySettingsScreen />);
    fireEvent(await screen.findByLabelText("Product analytics"), "valueChange", true);
    fireEvent(screen.getByLabelText("Product news & offers"), "valueChange", true);

    await act(async () => release.get("marketing")?.());

    expect(screen.getByLabelText("Product news & offers").props.disabled).toBe(false);
    expect(screen.getByLabelText("Product analytics").props.disabled).toBe(true);
    await act(async () => release.get("analytics")?.());
    expect(screen.getByLabelText("Product analytics").props.disabled).toBe(false);
  });
});

describe("data export", () => {
  it("saves the export as a dated JSON file, shares it, then deletes it", async () => {
    mockGet.mockImplementation(async (endpoint: string) =>
      endpoint === "/privacy/export?format=json" ? ok({ profile: { id: "u1" } }) : ok({ consents: [] }),
    );
    render(<PrivacySettingsScreen />);

    fireEvent.press(await screen.findByLabelText("Download your data"));
    await settle();

    const [file, contents] = mockWrite.mock.calls[0];
    expect(file).toMatch(FILE);
    expect(JSON.parse(contents)).toEqual({ profile: { id: "u1" } });
    expect(mockShare).toHaveBeenCalledWith(file, {
      mimeType: "application/json",
      UTI: "public.json",
      dialogTitle: "Fynvita data export",
    });
    expect(mockDeleteFile).toHaveBeenCalledWith(file, { idempotent: true });
    expect(alerts).toEqual([]);
  });

  it("says so, and writes nothing, when the export request fails", async () => {
    mockGet.mockImplementation(async (endpoint: string) =>
      endpoint === "/privacy/consent" ? ok({ consents: [] }) : failed("HTTP_500"),
    );
    render(<PrivacySettingsScreen />);

    fireEvent.press(await screen.findByLabelText("Download your data"));
    await settle();

    expect(alerts.map((a) => a.title)).toEqual(["Export failed"]);
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it("says so, and still deletes the file, when the share sheet fails", async () => {
    mockGet.mockImplementation(async (endpoint: string) =>
      endpoint === "/privacy/consent" ? ok({ consents: [] }) : ok({ profile: {} }),
    );
    mockShare.mockRejectedValue(new Error("TransactionTooLargeException"));
    render(<PrivacySettingsScreen />);

    fireEvent.press(await screen.findByLabelText("Download your data"));
    await settle();

    expect(alerts.map((a) => a.title)).toEqual(["Couldn't share your export"]);
    expect(mockDeleteFile).toHaveBeenCalledWith(expect.stringMatching(FILE), { idempotent: true });
  });

  it("says so, and writes nothing, on a device that cannot share files", async () => {
    mockGet.mockImplementation(async (endpoint: string) =>
      endpoint === "/privacy/consent" ? ok({ consents: [] }) : ok({ profile: {} }),
    );
    mockCanShare.mockResolvedValue(false);
    render(<PrivacySettingsScreen />);

    fireEvent.press(await screen.findByLabelText("Download your data"));
    await settle();

    expect(alerts).toEqual([
      expect.objectContaining({ title: "Couldn't share your export", message: "This device can't share files." }),
    ]);
    expect(mockWrite).not.toHaveBeenCalled();
  });
});

describe("account deletion", () => {
  it("sends the confirmation once, now, then signs out on a deletion", async () => {
    mockPost.mockResolvedValue(ok({ success: true, status: "completed" }));
    render(<PrivacySettingsScreen />);
    await screen.findByLabelText("Delete account");

    await deletePermanently();

    expect(mockPost).toHaveBeenCalledWith(
      "/privacy/delete",
      { confirm: "DELETE" },
      { offlineSupport: false, retryCount: 0 },
    );
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith("/(auth)/login");
  });

  it.each([
    ["rate-limited", failed("HTTP_429")],
    ["rolled back", failed("HTTP_500", { status: "failed" })],
  ])("says nothing was removed only when it knows: %s", async (_why, answer) => {
    mockPost.mockResolvedValue(answer);
    render(<PrivacySettingsScreen />);
    await screen.findByLabelText("Delete account");

    await deletePermanently();

    expect(alerts.at(-1)).toEqual(
      expect.objectContaining({
        title: "Not deleted",
        message: expect.stringContaining("nothing was removed"),
      }),
    );
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it("says the data is gone when only the sign-in remains", async () => {
    mockPost.mockResolvedValue(failed("HTTP_500", { status: "partial" }));
    render(<PrivacySettingsScreen />);
    await screen.findByLabelText("Delete account");

    await deletePermanently();

    expect(alerts.at(-1)).toEqual(
      expect.objectContaining({
        title: "Not finished",
        message: expect.stringContaining("Your data was deleted"),
      }),
    );
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it("does not say nothing was removed when finishing a partial deletion is refused", async () => {
    mockPost.mockResolvedValueOnce(failed("HTTP_500", { status: "partial" }));
    mockPost.mockResolvedValueOnce(failed("HTTP_429"));
    render(<PrivacySettingsScreen />);
    await screen.findByLabelText("Delete account");

    await deletePermanently();
    await deletePermanently();

    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(alerts.at(-1)?.title).toBe("Not finished");
  });

  it.each([
    ["a lost answer", failed("NETWORK_ERROR")],
    ["a 401, which a deleted account also answers", failed("HTTP_401")],
  ])("signs out and says it couldn't confirm, after %s", async (_why, answer) => {
    mockPost.mockResolvedValue(answer);
    render(<PrivacySettingsScreen />);
    await screen.findByLabelText("Delete account");

    await deletePermanently();

    expect(alerts.at(-1)?.title).toBe("Couldn't confirm");
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("shows the deletion in progress, and lets nothing start another", async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockPost.mockReturnValue(new Promise((done) => (answer = done)));
    render(<PrivacySettingsScreen />);
    await screen.findByLabelText("Delete account");

    fireEvent.press(screen.getByLabelText("Delete account"));
    const destroy = alerts[0].buttons?.find((b) => b.text === "Delete permanently");
    let pressed: Promise<void> = Promise.resolve();
    act(() => {
      // The handler is async; Alert types it as returning void.
      pressed = Promise.resolve(destroy?.onPress?.());
    });

    await waitFor(() => expect(screen.getByText("Deleting…")).toBeTruthy());
    expect(screen.getByLabelText("Delete account").props.accessibilityState?.disabled).toBe(true);
    await act(async () => {
      answer(ok({ success: true }));
      await pressed;
    });
  });
});
