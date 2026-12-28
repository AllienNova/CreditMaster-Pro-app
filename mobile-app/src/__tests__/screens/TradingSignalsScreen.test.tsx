/** Trading Signals (app/trading/signals.tsx), with the HTTP client and the order sheet mocked. */

import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { api } from "../../services/api/client";
import SignalsScreen from "../../../app/trading/signals";

// Hoisted above the imports by babel-jest.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});
jest.mock("../../components/trading/OrderEntrySheet", () => ({
  OrderEntrySheet: "OrderEntrySheet",
}));

const client = api as unknown as Record<"get" | "post" | "put" | "patch" | "delete", jest.Mock>;
const failed = {
  success: false,
  error: { code: "NETWORK_ERROR", message: "Network request failed" },
};
const pending = () => new Promise<never>(() => undefined);
const SIGNAL = {
  id: "s1",
  symbol: "MSFT",
  timestamp: "2026-12-20T12:00:00Z",
  source: "rule",
  type: "entry",
  side: "short",
  strength: 0.7,
  confidence: 0.7,
  entryPrice: 100,
  stopLoss: 110,
  targets: [90, 80],
  rationale: "Price fell under its average.",
  status: "active",
};
const list = (...signals: unknown[]) => ({ success: true, data: { signals } });

describe("Signals", () => {
  it("announces loading", () => {
    client.get.mockImplementation(pending);
    render(<SignalsScreen />);
    expect(screen.getByLabelText("Loading signals")).toBeTruthy();
  });

  it("shows one score, says what it isn't, and names the target prices", async () => {
    client.get.mockResolvedValue(list(SIGNAL, { ...SIGNAL, id: "s2", source: "new_kind", targets: null }));
    render(<SignalsScreen />);
    expect(await screen.findAllByLabelText("Engine score: 70%")).toHaveLength(2);
    expect(screen.getByText(/It is not the chance of a gain/)).toBeTruthy();
    expect(screen.queryByText(/confidence|strength/i)).toBeNull();
    expect(screen.getByLabelText("Source: Indicator rules")).toBeTruthy();
    expect(screen.getByLabelText("Source: New kind")).toBeTruthy();
    expect(screen.getByLabelText("Target price 2: $80.00")).toBeTruthy();
    expect(screen.getAllByText("Short entry")).toHaveLength(2);
  });

  it.each([
    ["entry", "long", "buy"],
    ["entry", "short", "sell"],
    ["exit", "long", "sell"],
    ["exit", "short", "buy"],
  ])("opens the order form for a %s on a %s as a %s, and sends nothing", async (type, side, trade) => {
    client.get.mockResolvedValue(list({ ...SIGNAL, type, side }));
    const view = render(<SignalsScreen />);
    fireEvent.press(await screen.findByRole("button", { name: "Open an order form for MSFT" }));
    const sheet = () =>
      view.UNSAFE_getByType("OrderEntrySheet" as unknown as React.ComponentType).props;
    expect(sheet()).toMatchObject({ visible: true, defaultSymbol: "MSFT", defaultSide: trade });
    act(() => sheet().onClose());
    expect(sheet().visible).toBe(false);
    expect(client.post).not.toHaveBeenCalled();
  });

  it("asks before dismissing, and says when it didn't happen", async () => {
    client.get.mockResolvedValue(list(SIGNAL));
    client.post.mockResolvedValue(failed);
    client.delete.mockResolvedValue(failed);
    const dialog = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    render(<SignalsScreen />);
    fireEvent.press(await screen.findByRole("button", { name: "Dismiss the MSFT signal" }));
    const sent = () => client.post.mock.calls.length + client.delete.mock.calls.length;
    expect(sent()).toBe(0);
    await act(async () => dialog.mock.calls[0][2]![1].onPress!());
    expect(sent()).toBe(1);
    expect(screen.getByText("The MSFT signal was not dismissed. Network request failed")).toBeTruthy();
    expect(screen.getByText("MSFT")).toBeTruthy();
  });

  it("tells no signals from a failed load", async () => {
    client.get.mockResolvedValueOnce(failed).mockResolvedValueOnce({ success: true, data: {} });
    const view = render(<SignalsScreen />);
    await screen.findByText("Network request failed");
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText(/form this app can't read/);
    expect(screen.queryByText("No active signals")).toBeNull();

    client.get.mockResolvedValueOnce(list()).mockResolvedValue(failed);
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No active signals")).toBeTruthy();
    await act(async () => {
      view.UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(screen.getByText(/This list may be out of date/)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Open a price chart" }));
    expect(router.push).toHaveBeenCalledWith("/trading/chart");
  });
});

describe("Analyze a symbol", () => {
  const analyze = async (symbol: string) => {
    client.get.mockResolvedValue(list());
    render(<SignalsScreen />);
    await screen.findByText("No active signals");
    fireEvent.changeText(screen.getByLabelText("Symbol to analyze"), symbol);
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "Analyze" })));
  };

  it("checks the symbol before spending credits", async () => {
    await analyze("not a symbol!");
    expect(screen.getByText(/Enter a symbol of up to 15/)).toBeTruthy();
    expect(client.post).not.toHaveBeenCalled();
  });

  it("shows the result as a result, not as a saved signal", async () => {
    client.post.mockResolvedValue({
      success: true,
      data: { fusedSignal: { side: "long", confidence: 0.62, consensus: 0.5 } },
    });
    await analyze("msft");
    expect(client.post).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Result for MSFT")).toBeTruthy();
    expect(screen.getByLabelText("Rules lean: Long (price rising)")).toBeTruthy();
    expect(screen.getByLabelText("Engines that agree: 50%")).toBeTruthy();
    expect(screen.getByText("This result is not saved to your signals.")).toBeTruthy();
    expect(screen.getByText("No active signals")).toBeTruthy();
  });

  it.each([
    ["HTTP_402", "x", "You don't have enough credits to analyze a symbol."],
    ["HTTP_400", "Unknown symbol", "No result for MSFT. Unknown symbol."],
    [
      "NETWORK_ERROR",
      "Network request failed",
      "No result for MSFT. Network request failed. It may still have used credits.",
    ],
  ])("explains %s", async (code, message, text) => {
    client.post.mockResolvedValue({ success: false, error: { code, message } });
    await analyze("MSFT");
    expect(screen.getByText(text)).toBeTruthy();
    expect(client.post).toHaveBeenCalledTimes(1);
  });
});
