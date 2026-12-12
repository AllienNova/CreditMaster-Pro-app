/** @jest-environment node */
const mockFlag = jest.fn();
jest.mock("@/lib/flags", () => ({ isFlagEnabledFailClosed: (...a: unknown[]) => mockFlag(...a) }));

import { decideLiveOrder } from "../live-orders";

describe("decideLiveOrder (R-TRD-02, ADR-0026)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("refuses while trading_live_orders is off or unreadable", async () => {
    mockFlag.mockResolvedValue(false);
    expect(await decideLiveOrder()).toMatchObject({ allowed: false, reason: "flag_off" });
    expect(mockFlag).toHaveBeenCalledWith("trading_live_orders");
  });

  it("still refuses with the flag on: no user broker account exists yet", async () => {
    mockFlag.mockResolvedValue(true);
    const decision = await decideLiveOrder();
    expect(decision).toMatchObject({ allowed: false, reason: "no_user_broker_account" });
    expect(decision.allowed === false && decision.message).toMatch(/your own brokerage account/);
  });
});
