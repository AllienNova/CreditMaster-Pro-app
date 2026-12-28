/**
 * creditBalanceStore — response-shape correctness + authenticated API calls
 * (TASK-MOB-W7-07 review fix / FND-071)
 *
 * Fix 1: mocks now return the REAL backend shape so any shape regression is caught.
 *
 * Real backend shapes (verified against web route files):
 *   GET  /api/credits/balance  → { balance: CreditBalance row, usage: { thisMonth, total } }
 *   GET  /api/credits/history  → { transactions: CreditTransaction[], total: number }
 *   POST /api/credits/purchase → { checkoutUrl: string, sessionId: string }
 */

import { act } from "@testing-library/react-native";

// ── mock the authed client — functions defined INSIDE factory to survive hoisting ──
jest.mock("../../services/api/client", () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
  },
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

// Guard against any residual bare fetch usage
const mockFetch = jest.fn();
global.fetch = mockFetch;

import {
  selectIsLow,
  selectRemainingPercent,
  useCreditBalanceStore,
} from "../creditBalanceStore";

/** The body the route sends: `balance` is the account row, not a number. */
const body = (creditBalance = 250, usedThisPeriod = 30) => ({
  balance: {
    creditBalance,
    usedThisPeriod,
    subscriptionAllowance: 500,
    purchasedCredits: 0,
    periodEnd: "2027-01-31T00:00:00.000Z",
  },
  usage: { thisMonth: usedThisPeriod, total: 120 },
});

// Grab mock handles via require() — safe after hoisting completes
const { api: mockApi } = require("../../services/api/client");

describe("creditBalanceStore — authenticated API calls + shape correctness", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    // Reset store state
    useCreditBalanceStore.setState({
      balance: null,
      transactions: [],
      loading: false,
      error: null,
    });
  });

  // ---------------------------------------------------------------------------
  // fetchBalance
  // ---------------------------------------------------------------------------

  it("fetchBalance calls api.get('/credits/balance') and NOT bare fetch", async () => {
    mockApi.get.mockResolvedValueOnce({
      success: true,
      data: body(),
    });

    await act(async () => {
      await useCreditBalanceStore.getState().fetchBalance();
    });

    expect(mockApi.get).toHaveBeenCalledTimes(1);
    expect(mockApi.get).toHaveBeenCalledWith("/credits/balance");
    // No doubled prefix
    expect(mockApi.get.mock.calls[0][0]).not.toContain("/api/");
    // bare fetch must not have been called with a credits path
    const fetchCalls = (mockFetch.mock.calls as unknown[][]).filter(
      (c) => typeof c[0] === "string" && (c[0] as string).includes("credits"),
    );
    expect(fetchCalls).toHaveLength(0);
  });

  it("fetchBalance stores the real backend shape in state", async () => {
    // This test uses the REAL backend response shape — if the store mapping
    // is wrong, the stored balance will have undefined fields.
    const realBackendResponse = body();
    mockApi.get.mockResolvedValueOnce({
      success: true,
      data: realBackendResponse,
    });

    await act(async () => {
      await useCreditBalanceStore.getState().fetchBalance();
    });

    const stored = useCreditBalanceStore.getState().balance;
    expect(stored).not.toBeNull();
    expect(stored!.balance.creditBalance).toBe(250);
    expect(stored!.usage.thisMonth).toBe(30);
    expect(stored!.usage.total).toBe(120);
    expect(useCreditBalanceStore.getState().error).toBeNull();
  });

  it("fetchBalance treats a body without a number of credits as a failure, not 0", async () => {
    mockApi.get.mockResolvedValueOnce({
      success: true,
      data: { balance: 100, usage: { thisMonth: 10, total: 50 } },
    });

    await act(async () => {
      await useCreditBalanceStore.getState().fetchBalance();
    });

    expect(useCreditBalanceStore.getState().balance).toBeNull();
    expect(useCreditBalanceStore.getState().error).toBeTruthy();
  });

  it("fetchBalance sets error state on api failure", async () => {
    mockApi.get.mockResolvedValueOnce({
      success: false,
      error: { code: "HTTP_500", message: "Server error", retryable: true },
      message: "Server error",
    });

    await act(async () => {
      await useCreditBalanceStore.getState().fetchBalance();
    });

    expect(useCreditBalanceStore.getState().balance).toBeNull();
    expect(useCreditBalanceStore.getState().error).toBeTruthy();
  });

  // ---------------------------------------------------------------------------
  // fetchHistory
  // ---------------------------------------------------------------------------

  it("fetchHistory calls api.get('/credits/history?limit=...&offset=...') and NOT bare fetch", async () => {
    // Real backend shape: { transactions: [], total: number }
    mockApi.get.mockResolvedValueOnce({
      success: true,
      data: { transactions: [], total: 0 },
    });

    await act(async () => {
      await useCreditBalanceStore.getState().fetchHistory(10, 0);
    });

    expect(mockApi.get).toHaveBeenCalledTimes(1);
    const calledPath = mockApi.get.mock.calls[0][0] as string;
    expect(calledPath).toMatch(/^\/credits\/history/);
    expect(calledPath).toContain("limit=10");
    expect(calledPath).toContain("offset=0");
    expect(calledPath).not.toContain("/api/");

    const fetchCalls = (mockFetch.mock.calls as unknown[][]).filter(
      (c) => typeof c[0] === "string" && (c[0] as string).includes("credits"),
    );
    expect(fetchCalls).toHaveLength(0);
  });

  // ---------------------------------------------------------------------------
  // purchasePack
  // ---------------------------------------------------------------------------

  it("purchasePack calls api.post('/credits/purchase', {packType}) and returns checkoutUrl", async () => {
    // Real backend shape: { checkoutUrl: string, sessionId: string }
    mockApi.post.mockResolvedValueOnce({
      success: true,
      data: {
        checkoutUrl: "https://checkout.stripe.com/pay/cs_test_abc123",
        sessionId: "cs_test_abc123",
      },
    });

    let result: { success: boolean; checkoutUrl?: string; error?: string } = {
      success: false,
    };
    await act(async () => {
      result = await useCreditBalanceStore.getState().purchasePack("starter");
    });

    expect(mockApi.post).toHaveBeenCalledTimes(1);
    expect(mockApi.post.mock.calls[0][0]).toBe("/credits/purchase");
    expect(mockApi.post.mock.calls[0][1]).toEqual({ packType: "starter" });
    expect(mockApi.post.mock.calls[0][0]).not.toContain("/api/");
    expect(result.success).toBe(true);
    expect(result.checkoutUrl).toBe(
      "https://checkout.stripe.com/pay/cs_test_abc123",
    );

    const fetchCalls = (mockFetch.mock.calls as unknown[][]).filter(
      (c) => typeof c[0] === "string" && (c[0] as string).includes("credits"),
    );
    expect(fetchCalls).toHaveLength(0);
  });

  it("purchasePack is sent once and never queued for later", async () => {
    mockApi.post.mockResolvedValueOnce({
      success: true,
      data: { checkoutUrl: "https://checkout.stripe.com/x", sessionId: "x" },
    });
    await act(async () => {
      await useCreditBalanceStore.getState().purchasePack("value");
    });
    expect(mockApi.post.mock.calls[0][2]).toEqual({
      offlineSupport: false,
      retryCount: 0,
    });
  });

  it.each([
    ["a refusal", { success: false, error: { message: "Card service down" } }, "Card service down"],
    ["no checkout address", { success: true, data: {} }, "Checkout could not be opened"],
  ])("purchasePack reports %s and leaves the balance error alone", async (_n, response, message) => {
    mockApi.post.mockResolvedValueOnce(response);
    let result: { success: boolean; error?: string } = { success: true };
    await act(async () => {
      result = await useCreditBalanceStore.getState().purchasePack("starter");
    });
    expect(result).toEqual({ success: false, error: message });
    expect(useCreditBalanceStore.getState().error).toBeNull();
    expect(useCreditBalanceStore.getState().loading).toBe(false);
  });

  it("a failed history read does not mark the balance as failed", async () => {
    mockApi.get.mockResolvedValueOnce({ success: false, message: "down" });
    await act(async () => {
      await useCreditBalanceStore.getState().fetchHistory(10, 0);
    });
    const state = useCreditBalanceStore.getState();
    expect(state.historyError).toBe("down");
    expect(state.error).toBeNull();
    expect(state.historyLoading).toBe(false);
  });

  it("a later history page is added to the first", async () => {
    const tx = (id: string) => ({
      id,
      actionType: "chat_message",
      creditsConsumed: 1,
      creditsAdded: 0,
      balanceAfter: 9,
      createdAt: "2026-12-01T00:00:00Z",
      metadata: {},
    });
    mockApi.get
      .mockResolvedValueOnce({ success: true, data: { transactions: [tx("a")] } })
      .mockResolvedValueOnce({ success: true, data: { transactions: [tx("b")] } });
    await act(async () => {
      await useCreditBalanceStore.getState().fetchHistory(1, 0);
      await useCreditBalanceStore.getState().fetchHistory(1, 1);
    });
    expect(useCreditBalanceStore.getState().transactions.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it.each([
    [250, 30, 89, false],
    [19, 81, 19, true],
    [20, 80, 20, false],
    [0, 0, 0, true],
  ])("%i left and %i used is %i%%, low: %s", (left, used, percent, low) => {
    useCreditBalanceStore.setState({ balance: body(left, used) });
    const state = useCreditBalanceStore.getState();
    expect(selectRemainingPercent(state)).toBe(percent);
    expect(selectIsLow(state)).toBe(low);
  });

  it("knows no percentage, and warns of nothing, before a balance is read", () => {
    const state = useCreditBalanceStore.getState();
    expect(selectRemainingPercent(state)).toBeNull();
    expect(selectIsLow(state)).toBe(false);
  });
});
