/**
 * Risk Management (app/trading/risk.tsx), with only the HTTP client mocked. The
 * kill switch may be called on or off only when the server was read back.
 */

import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { api } from "../../services/api/client";
import { useAuthStore } from "../../store/authStore";
import RiskScreen from "../../../app/trading/risk";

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
const ok = (data: unknown) => ({ success: true, data });
const METRICS = {
  canTrade: true,
  blockReasons: [],
  openPositions: 1,
  riskLevel: "low",
  riskScore: 12,
  portfolioHeat: 0.02,
  maxHeat: 0.06,
  currentDrawdown: 0.01,
  maxDrawdown: 0.15,
  killSwitch: { active: false },
};
const SETTINGS = {
  maxHeat: 0.06,
  maxPositionSize: 0.1,
  maxDailyLoss: 0.02,
  maxDrawdown: 0.15,
  maxGrossExposure: 2,
};
const POSITION = {
  id: "p1",
  userId: "me",
  symbol: "MSFT",
  side: "short",
  quantity: 2,
  avgEntryPrice: 100,
  currentPrice: 90,
  marketValue: 180,
  unrealizedPL: 20,
  unrealizedPLPercent: 0.1,
};

function serve(over: Record<string, unknown> = {}) {
  const answers: Record<string, unknown> = {
    metrics: ok(METRICS),
    settings: ok(SETTINGS),
    killswitch: ok({ active: false }),
    positions: ok({ openPositions: [POSITION] }),
    ...over,
  };
  client.get.mockImplementation((path: string) =>
    Promise.resolve(answers[path.split("action=")[1] ?? "positions"] ?? answers.positions),
  );
}
async function acceptDialog(spy: jest.SpyInstance) {
  const buttons = spy.mock.calls[spy.mock.calls.length - 1][2];
  await act(async () => buttons[buttons.length - 1].onPress());
}
let dialog: jest.SpyInstance;

beforeEach(() => {
  useAuthStore.setState({ user: { id: "me" } as never });
  dialog = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});

describe("Kill switch", () => {
  it("is being checked, then off, then unknown when the server can't be read", async () => {
    client.get.mockImplementation(pending);
    const first = render(<RiskScreen />);
    expect(screen.getByLabelText("Status: Checking")).toBeTruthy();
    first.unmount();

    serve();
    const second = render(<RiskScreen />);
    expect(await screen.findByLabelText("Status: Off")).toBeTruthy();
    second.unmount();

    serve({ metrics: failed });
    render(<RiskScreen />);
    expect(await screen.findByLabelText(/Status: Unknown/)).toBeTruthy();
    // It can still be turned on.
    expect(screen.getByRole("button", { name: "Turn on kill switch" })).toBeTruthy();
  });

  it("asks first, doesn't promise to cancel orders, and trusts only the read back", async () => {
    serve();
    client.post.mockResolvedValue(ok({ active: true }));
    render(<RiskScreen />);
    fireEvent.press(await screen.findByRole("button", { name: "Turn on kill switch" }));
    expect(client.post).not.toHaveBeenCalled();
    expect(dialog.mock.calls[0][1]).toMatch(/does not stop new orders, cancel open orders or close positions/);

    // The route said yes, but nothing was saved.
    await acceptDialog(dialog);
    expect(client.post).toHaveBeenCalledTimes(1);
    expect(client.post.mock.calls[0][2]).toMatchObject({ offlineSupport: false });
    expect(screen.getByText(/The kill switch may not be on\./)).toBeTruthy();

    serve({
      killswitch: ok({ active: true }),
      metrics: ok({
        ...METRICS,
        killSwitch: { active: true, reason: "Stop", activatedAt: "2026-12-01T12:00:00Z" },
      }),
    });
    fireEvent.press(screen.getByRole("button", { name: "Turn on kill switch" }));
    await acceptDialog(dialog);
    expect(screen.getByLabelText("Status: On. Trading halt recorded.")).toBeTruthy();
    expect(screen.getByLabelText("Reason: Stop")).toBeTruthy();
    expect(screen.queryByText(/may not be on/)).toBeNull();
  });

  it("asks before turning it off, and says when it may still be on", async () => {
    const on = { ...METRICS, killSwitch: { active: true } };
    serve({ metrics: ok(on), killswitch: failed });
    client.post.mockResolvedValue(failed);
    render(<RiskScreen />);
    fireEvent.press(await screen.findByRole("button", { name: "Turn off kill switch" }));
    expect(client.post).not.toHaveBeenCalled();
    await acceptDialog(dialog);
    expect(
      screen.getByText("The kill switch may still be on. Network request failed. Try again."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn off kill switch" })).toBeTruthy();
  });
});

describe("Overview", () => {
  it("shows the check and exposure for the user's own position", async () => {
    serve();
    render(<RiskScreen />);
    expect(await screen.findByLabelText("Result: No limit reached")).toBeTruthy();
    expect(screen.getByLabelText("Risk level: Low")).toBeTruthy();
    expect(screen.getByLabelText("Net (long minus short): -$180")).toBeTruthy();
    expect(screen.getByLabelText("Largest position: MSFT, 100% of gross")).toBeTruthy();
    expect(screen.getByLabelText("Drawdown from peak equity: 1.0% of 15.0% allowed")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "View positions" }));
    expect(router.push).toHaveBeenLastCalledWith("/trading/positions");
    fireEvent.press(screen.getByRole("button", { name: "Review open orders" }));
    expect(router.push).toHaveBeenLastCalledWith("/trading/orders");
  });

  it("says what can't be checked when no account size is on file", async () => {
    serve({ metrics: ok({ ...METRICS, currentDrawdown: null, riskScore: null, riskLevel: null }) });
    render(<RiskScreen />);
    expect(
      await screen.findByLabelText("Result: Partly checked. No limit reached so far."),
    ).toBeTruthy();
    expect(screen.getByText(/No account size is on file/)).toBeTruthy();
    expect(screen.getByLabelText("Risk level: Not available")).toBeTruthy();
    expect(screen.queryByText("Drawdown from peak equity")).toBeNull();
  });

  it("gives the server's reasons for a block and hides a score that isn't the user's", async () => {
    serve({
      metrics: ok({ ...METRICS, canTrade: false, blockReasons: ["Heat limit"], openPositions: 9 }),
      positions: ok({ openPositions: [] }),
    });
    render(<RiskScreen />);
    expect(await screen.findByLabelText("Result: Trading blocked")).toBeTruthy();
    expect(screen.getByText("Heat limit")).toBeTruthy();
    expect(screen.queryByText("Risk level")).toBeNull();
    expect(screen.getByText(/risk score and heat are hidden/)).toBeTruthy();
    expect(screen.getByText(/no exposure to show/)).toBeTruthy();
  });

  it("reports failures and loads again", async () => {
    serve({ metrics: failed, positions: failed });
    const view = render(<RiskScreen />);
    expect(await screen.findByText("We couldn't load the risk check")).toBeTruthy();
    expect(screen.getByText("We couldn't load your exposure")).toBeTruthy();

    serve();
    const retries = screen.getAllByRole("button", { name: "Try again" });
    await act(async () => retries.forEach((button) => fireEvent.press(button)));
    expect(screen.getByLabelText("Result: No limit reached")).toBeTruthy();

    serve({ metrics: failed });
    await act(async () => {
      view.UNSAFE_getByType("RefreshControl" as unknown as React.ComponentType).props.onRefresh();
    });
    expect(screen.getByText(/These figures may be out of date/)).toBeTruthy();
    expect(screen.getByLabelText(/Status: Unknown/)).toBeTruthy();
  });
});

describe("Limits", () => {
  const open = async () => {
    render(<RiskScreen />);
    await screen.findByLabelText("Status: Off");
    fireEvent.press(screen.getByRole("button", { name: "My limits" }));
  };

  it("shows percentages as percentages and exposure as a multiple", async () => {
    serve();
    await open();
    expect(screen.getByLabelText("Max portfolio heat: 6%")).toBeTruthy();
    expect(screen.getByLabelText("Max gross exposure: 2 times account size")).toBeTruthy();
  });

  it("refuses a value outside the route's range, then saves one inside it", async () => {
    serve();
    await open();
    fireEvent.press(screen.getByRole("button", { name: "Change max drawdown" }));
    const field = screen.getByLabelText("Max drawdown");
    fireEvent.changeText(field, "90");
    fireEvent.press(screen.getByRole("button", { name: "Save max drawdown" }));
    expect(screen.getByText("Enter a number from 5 to 25%.")).toBeTruthy();
    expect(client.post).not.toHaveBeenCalled();

    client.post.mockResolvedValueOnce(failed).mockResolvedValue(ok(SETTINGS));
    fireEvent.changeText(field, "20");
    await act(async () => fireEvent.press(screen.getByRole("button", { name: "Save max drawdown" })));
    expect(screen.getByText("Max drawdown was not saved. Network request failed")).toBeTruthy();

    await act(async () => fireEvent(field, "submitEditing"));
    expect(JSON.stringify(client.post.mock.calls[1][1])).toContain('"maxDrawdown":0.2');
    expect(screen.getByText("Max drawdown saved.")).toBeTruthy();
  });

  it("leaves a limit alone on Cancel", async () => {
    serve();
    await open();
    fireEvent.press(screen.getByRole("button", { name: "Change max gross exposure" }));
    fireEvent.press(screen.getByRole("button", { name: "Keep max gross exposure as it is" }));
    expect(screen.queryByRole("button", { name: "Save max gross exposure" })).toBeNull();
    expect(client.post).not.toHaveBeenCalled();
  });

  it("reports limits that didn't load", async () => {
    serve({ settings: failed });
    await open();
    expect(screen.getByText("We couldn't load your limits")).toBeTruthy();
    serve();
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("Max portfolio heat: 6%")).toBeTruthy();
  });
});

it("says risk is not measured when there is no account equity", async () => {
  serve({ metrics: ok({ ...METRICS, portfolioHeat: null }) });
  render(<RiskScreen />);
  expect(await screen.findByLabelText(/: Not measured$/)).toBeTruthy();
});
