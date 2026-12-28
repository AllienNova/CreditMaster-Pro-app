/** Positions (app/trading/positions.tsx), with only the HTTP client mocked. */

import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { api } from "../../services/api/client";
import { useAuthStore } from "../../store/authStore";
import PositionsScreen from "../../../app/trading/positions";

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
const position = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  userId: "me",
  symbol: "MSFT",
  side: "long",
  quantity: 2,
  avgEntryPrice: 100,
  currentPrice: 90,
  marketValue: 180,
  unrealizedPL: -20,
  unrealizedPLPercent: -0.1,
  ...over,
});
const SHORT = position({
  id: "p2",
  symbol: "NVDA",
  side: "short",
  unrealizedPL: 5,
  unrealizedPLPercent: 0.05,
  stopLossPrice: 120,
  takeProfitPrice: 80,
});
const holding = (...openPositions: unknown[]) => ({ success: true, data: { openPositions } });

/** Press the last button of the dialog that was just opened. */
async function acceptDialog(spy: jest.SpyInstance) {
  const buttons = spy.mock.calls[spy.mock.calls.length - 1][2];
  await act(async () => buttons[buttons.length - 1].onPress());
}
const closedIds = () => client.post.mock.calls.map(([, body]) => body);

beforeEach(() => {
  useAuthStore.setState({ user: { id: "me" } as never });
});

describe("Positions", () => {
  it("announces loading", () => {
    client.get.mockImplementation(pending);
    render(<PositionsScreen />);
    expect(screen.getByLabelText("Loading positions")).toBeTruthy();
  });

  it("shows the user's own positions, with signs and the stops the server sent", async () => {
    client.get.mockResolvedValue(
      holding(position(), SHORT, position({ id: "x", userId: "other", symbol: "TSLA" })),
    );
    render(<PositionsScreen />);
    expect(await screen.findByLabelText("Open positions: 2")).toBeTruthy();
    expect(screen.getByLabelText("Unrealized gain or loss: -$15.00")).toBeTruthy();
    expect(screen.getByLabelText("Unrealized gain or loss: +$5.00 (+5.00%)")).toBeTruthy();
    expect(screen.getByLabelText("Stop loss: $120.00")).toBeTruthy();
    expect(screen.getByLabelText("Take profit: $80.00")).toBeTruthy();
    expect(screen.queryByText("TSLA")).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Open the NVDA chart" }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/trading/chart",
      params: { symbol: "NVDA" },
    });
  });

  it("sends nobody's positions to an empty state", async () => {
    client.get.mockResolvedValue(holding(position({ userId: "other" })));
    render(<PositionsScreen />);
    expect(await screen.findByText("No open positions")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Open paper trading" }));
    expect(router.push).toHaveBeenCalledWith("/trading/paper");
  });

  it.each([
    ["a refused request", failed, "Network request failed"],
    ["no list", { success: true, data: {} }, /form this app can't read/],
    ["a broken row", holding(position({ marketValue: null })), /form this app can't read/],
  ])("reports %s as a failure and loads again", async (_name, answer, text) => {
    client.get.mockResolvedValueOnce(answer).mockResolvedValue(holding(position()));
    render(<PositionsScreen />);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText("No open positions")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("MSFT")).toBeTruthy();
  });

  it("asks for a sign in when there is no user", async () => {
    useAuthStore.setState({ user: null });
    render(<PositionsScreen />);
    expect(await screen.findByText("Sign in again to see your positions.")).toBeTruthy();
    expect(client.get).not.toHaveBeenCalled();
  });

  it("asks first, says it is a record only, then closes that one position", async () => {
    client.get.mockResolvedValueOnce(holding(position(), SHORT)).mockResolvedValue(holding(SHORT));
    client.post.mockResolvedValue({ success: true, data: {} });
    const dialog = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    render(<PositionsScreen />);
    fireEvent.press(await screen.findByRole("button", { name: "Mark MSFT closed" }));
    expect(client.post).not.toHaveBeenCalled();
    expect(dialog.mock.calls[0][1]).toMatch(/does not send an order to your broker/);

    await acceptDialog(dialog);
    expect(closedIds()).toEqual([expect.objectContaining({ positionId: "p1" })]);
    expect(screen.getByText("Marked closed: MSFT.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark MSFT closed" })).toBeNull();
  });

  it("closes all by id, never with the server's close-all, and reports each result", async () => {
    const THIRD = position({ id: "p3", symbol: "AMD" });
    client.get.mockResolvedValue(holding(position(), SHORT, THIRD));
    client.post
      .mockResolvedValueOnce({ success: true, data: {} })
      .mockResolvedValueOnce({ success: false, error: { code: "HTTP_409", message: "Locked" } })
      .mockResolvedValueOnce(failed);
    const dialog = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    render(<PositionsScreen />);
    fireEvent.press(await screen.findByRole("button", { name: "Mark all closed" }));
    await acceptDialog(dialog);

    expect(closedIds().map((body) => body.positionId)).toEqual(["p1", "p2", "p3"]);
    expect(JSON.stringify(client.post.mock.calls)).not.toMatch(/closeAll/i);
    expect(
      screen.getByText(
        "Marked closed: MSFT. Not closed: NVDA (Locked). We couldn't confirm: AMD. Check the list below before trying again.",
      ),
    ).toBeTruthy();
  });

  it("marks the list as old when a refresh fails", async () => {
    client.get.mockResolvedValueOnce(holding(position())).mockResolvedValue(failed);
    const view = render(<PositionsScreen />);
    await screen.findByText("MSFT");
    await act(async () => {
      view.UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(screen.getByText(/This list may be out of date/)).toBeTruthy();
  });
});
