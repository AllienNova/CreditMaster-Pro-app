/**
 * Paper trading must never invent an account or pretend an action succeeded
 * when the API failed.
 */
import { act } from "@testing-library/react-native";
import { useTradingStore } from "../tradingStore";
import tradingApi from "../../services/api/trading";

jest.mock("../../services/api/trading", () => ({
  __esModule: true,
  default: {
    getPaperAccount: jest.fn(),
    resetPaperAccount: jest.fn(),
    closePaperPosition: jest.fn(),
    cancelPaperOrder: jest.fn(),
  },
}));

const api = tradingApi as unknown as Record<string, jest.Mock>;

const account = {
  id: "acct",
  name: "Paper",
  cashBalance: 1000,
  balance: 1000,
  equity: 1000,
  buyingPower: 1000,
  portfolioValue: 0,
  totalValue: 1000,
  dayChange: 0,
  dayChangePercent: 0,
  createdAt: "2026-10-01T00:00:00Z",
  positions: [{ id: "p1", symbol: "AAPL" }],
  orders: [{ id: "o1", symbol: "TSLA", status: "pending" }],
};

describe("paper trading honesty", () => {
  beforeEach(() => {
    useTradingStore.setState({ paperAccount: null, error: null, isLoading: false } as never);
  });

  it("does not invent an account when the API fails", async () => {
    api.getPaperAccount.mockResolvedValue({ success: false, error: { message: "down" } });
    await act(() => useTradingStore.getState().fetchPaperAccount());
    expect(useTradingStore.getState().paperAccount).toBeNull();
    expect(useTradingStore.getState().error).toBe("down");
  });

  it("does not invent an account when the API throws", async () => {
    api.getPaperAccount.mockRejectedValue(new Error("network"));
    await act(() => useTradingStore.getState().fetchPaperAccount());
    expect(useTradingStore.getState().paperAccount).toBeNull();
    expect(useTradingStore.getState().error).toBe("network");
  });

  it("keeps a position open when closing it failed", async () => {
    useTradingStore.setState({ paperAccount: account } as never);
    api.closePaperPosition.mockRejectedValue(new Error("rejected"));
    await act(() => useTradingStore.getState().closePaperPosition("p1"));
    expect(useTradingStore.getState().paperAccount?.positions).toHaveLength(1);
    expect(useTradingStore.getState().error).toBe("rejected");
  });

  it("keeps an order pending when cancelling it failed", async () => {
    useTradingStore.setState({ paperAccount: account } as never);
    api.cancelPaperOrder.mockResolvedValue({ success: false, error: { message: "no" } });
    await act(() => useTradingStore.getState().cancelPaperOrder("o1"));
    expect(useTradingStore.getState().paperAccount?.orders?.[0]?.status).toBe("pending");
    expect(useTradingStore.getState().error).toBe("no");
  });
});
