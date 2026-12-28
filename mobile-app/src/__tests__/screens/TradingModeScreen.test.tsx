/** Trading Mode (app/trading/mode-status.tsx), with only the HTTP client mocked. */

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { api } from "../../services/api/client";
import ModeStatusScreen from "../../../app/trading/mode-status";

// Hoisted above the imports by babel-jest.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});

const client = api as unknown as Record<"get" | "post" | "put" | "patch" | "delete", jest.Mock>;
const failed = {
  success: false,
  error: { code: "NETWORK_ERROR", message: "Network request failed" },
};
const pending = () => new Promise<never>(() => undefined);

const status = (over: Record<string, unknown> = {}) => ({
  success: true,
  data: {
    currentMode: "watch",
    modeStartDate: "2026-11-01T12:00:00Z",
    graduationProgress: {
      nextMode: "guided",
      criteria: {
        paperTrades: { current: 12, required: 30, met: false },
        userOptIn: { current: true, required: true, met: true },
      },
      allCriteriaMet: false,
      summary: "1 of 2 requirements met",
      ...over,
    },
  },
});
const permissions = {
  success: true,
  data: {
    canViewSignals: true,
    canPaperTrade: true,
    canPlaceLiveOrders: false,
    requiresConfirmation: true,
  },
};
const answer = (mode: unknown, allowed: unknown = permissions) =>
  client.get.mockImplementation((path: string) =>
    Promise.resolve(path.endsWith("/permissions") ? allowed : mode),
  );

describe("Trading mode", () => {
  it("announces loading", () => {
    client.get.mockImplementation(pending);
    render(<ModeStatusScreen />);
    expect(screen.getByLabelText("Loading your trading mode")).toBeTruthy();
  });

  it("shows the mode, each requirement in words, and what is allowed", async () => {
    answer(status());
    render(<ModeStatusScreen />);

    expect(await screen.findByText("Watch")).toBeTruthy();
    expect(screen.getByLabelText("Paper trades completed: 12 of 30. Not met")).toBeTruthy();
    expect(screen.getByLabelText("You have opted in: Met")).toBeTruthy();
    expect(screen.getByLabelText("Place live orders: No")).toBeTruthy();
    // The answer left this one out, so it is not reported as "No".
    expect(screen.getByLabelText("Trades can run automatically: Not available")).toBeTruthy();
  });

  it.each([
    [false, "Requirements not met yet."],
    [true, "All requirements are met."],
  ])("never offers to change the mode (requirements met: %s)", async (allCriteriaMet, text) => {
    answer(status({ allCriteriaMet }));
    render(<ModeStatusScreen />);

    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByText("You can't change your trading mode in this app.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(client.post).not.toHaveBeenCalled();
  });

  it("offers no move from the last mode", async () => {
    answer(status({ nextMode: null, criteria: {}, summary: "This is the last mode." }));
    render(<ModeStatusScreen />);
    expect(await screen.findByText("This is the last mode.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reports each failed load on its own and loads again on Try again", async () => {
    answer(failed, failed);
    render(<ModeStatusScreen />);
    expect(
      await screen.findByLabelText("We couldn't load your trading mode. Network request failed"),
    ).toBeTruthy();
    expect(screen.getByText("We couldn't load what this mode allows")).toBeTruthy();

    answer(status());
    fireEvent.press(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect(await screen.findByText("Watch")).toBeTruthy();
  });

  it("treats an answer it can't read as a failure, and marks old data as old", async () => {
    answer({ success: true, data: {} });
    const { UNSAFE_getByType } = render(<ModeStatusScreen />);
    expect(await screen.findByText("We couldn't load your trading mode")).toBeTruthy();

    answer(status());
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Watch");

    answer(failed);
    await act(async () => {
      UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(
      screen.getByText("We couldn't reload your trading mode. This may be out of date."),
    ).toBeTruthy();
    expect(screen.getByText("Watch")).toBeTruthy();
  });
});
