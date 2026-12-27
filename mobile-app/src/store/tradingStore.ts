/**
 * Trading Store
 *
 * Zustand store for trading state management
 */

import { create } from "zustand";
import { toArray } from "./toArray";
import type { ApiResponse } from "../services/api/types";
import tradingApi, {
  refusedForCertain,
  refusalMessage,
  Order,
  Position,
  TradingSignal,
  RiskMetrics,
  RiskSettings,
  PositionSummary,
  TradeHistoryItem,
  TradeStats,
  PaperAccount,
  OrderRequest,
  OrderSide,
  PositionSide,
  SignalSource,
  TradeRecord,
  PaperPosition,
  PaperOrder,
  PaperOrderRequest,
} from "../services/api/trading";

// ============================================================================
// TYPES
// ============================================================================

export interface CreateOrderResult {
  success: boolean;
  error?: string;
}

/**
 * Where the paper account stands: "missing" is a real answer (no account
 * yet), not a failure, and "error" means the last load failed.
 */
export type PaperStatus = "idle" | "loading" | "ready" | "missing" | "error";

/**
 * What became of a paper action. "refused" is the server's answer, given for
 * certain; "unconfirmed" may have gone through; "busy" was never sent.
 */
export type PaperActionOutcome =
  | { status: "done" }
  | { status: "refused"; message: string }
  | { status: "unconfirmed" }
  | { status: "busy" };

/** How a paper load ended: what the server holds, or "error" when it could not be read. */
export type PaperLoad = "ready" | "missing" | "error";

/**
 * Whether a live list is the server's latest answer. "failed" keeps the last
 * list, which may be out of date; "idle" means no load has started yet.
 */
export type LiveLoad = "idle" | "loading" | "ready" | "failed";

/**
 * What the paper screen says about its actions. "unconfirmed": one may have
 * gone through; it stays until the user dismisses it, since the account it
 * asks them to check is only worth reading once it has loaded. "refused": the
 * server refused one and nothing changed. "unrefreshed": one went through,
 * but the account could not be reloaded to show it.
 */
export interface PaperNotice {
  id: number;
  kind: "unconfirmed" | "refused" | "unrefreshed";
  message: string;
}

interface TradingState {
  // Orders
  orders: Order[];
  openOrders: Order[];
  ordersLoad: LiveLoad;

  // Positions
  positions: Position[];
  openPositions: Position[];
  positionSummary: PositionSummary | null;

  // Signals
  signals: TradingSignal[];
  signalSummary: {
    total: number;
    active: number;
    bySource: Record<SignalSource, number>;
    avgConfidence: number;
  } | null;

  // Risk
  riskMetrics: RiskMetrics | null;
  riskSettings: RiskSettings | null;

  // Trade History
  tradeHistory: TradeHistoryItem[];
  tradeStats: TradeStats | null;

  // Paper Trading — its own status and errors, never the shared ones below:
  // a failure on another trading screen must not show here, nor this there.
  paperAccount: PaperAccount | null;
  paperPositions: PaperPosition[];
  paperOrders: PaperOrder[];
  paperStatus: PaperStatus;
  /** Why the account could not be loaded (paperStatus "error"). */
  paperError: string | null;
  /** Why positions could not be loaded; the account still shows. */
  paperPositionsError: string | null;
  /** Why orders could not be loaded; the account still shows. */
  paperOrdersError: string | null;
  /** What the screen must say about paper actions, oldest first. */
  paperNotices: PaperNotice[];
  /** A create, reset, close, cancel or order is in flight; none other is sent. */
  paperActionPending: boolean;
  /**
   * A live order that was sent and never confirmed ("Buy 10 AAPL"): it may
   * exist, so no live order is sent until the user says they have checked.
   */
  unconfirmedLiveOrder: string | null;

  // UI State
  selectedSymbol: string | null;
  activeTab: "positions" | "orders" | "signals" | "history";
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  lastUpdated: string | null;
}

interface TradingActions {
  // Orders
  fetchOrders: () => Promise<void>;
  createOrder: (order: OrderRequest) => Promise<CreateOrderResult>;
  cancelOrder: (orderId: string) => Promise<void>;
  cancelAllOrders: () => Promise<void>;

  // Positions
  fetchPositions: () => Promise<void>;
  closePosition: (positionId: string, closePrice?: number) => Promise<void>;
  closeAllPositions: () => Promise<void>;

  // Signals
  fetchSignals: () => Promise<void>;
  analyzeSymbol: (symbol: string) => Promise<TradingSignal | null>;
  cancelSignal: (signalId: string) => Promise<void>;

  // Risk
  fetchRiskMetrics: () => Promise<void>;
  fetchRiskSettings: () => Promise<void>;
  updateRiskSettings: (settings: Partial<RiskSettings>) => Promise<void>;
  activateKillSwitch: (reason: string) => Promise<void>;
  deactivateKillSwitch: () => Promise<void>;

  // Trade History
  fetchTradeHistory: (params?: {
    startDate?: string;
    endDate?: string;
    outcome?: "win" | "loss" | "breakeven";
  }) => Promise<void>;
  fetchTradeStats: (
    period?: "day" | "week" | "month" | "year" | "all",
  ) => Promise<void>;

  // Paper Trading
  loadPaperTrading: () => Promise<PaperLoad>;
  /**
   * A reload the user asked for. When it succeeds, the refusals and reload
   * failures it found go; a warning that an action may have gone through stays.
   */
  refreshPaperTrading: () => Promise<void>;
  createPaperAccount: () => Promise<void>;
  resetPaperAccount: () => Promise<void>;
  closePaperPosition: (positionId: string) => Promise<void>;
  cancelPaperOrder: (orderId: string) => Promise<void>;
  /** For the order sheet: a refusal is returned to it, not shown on the screen. */
  placePaperOrder: (order: PaperOrderRequest) => Promise<PaperActionOutcome>;
  dismissPaperNotice: (id: number) => void;
  /**
   * A live order was sent and never confirmed: hold live orders, and reload
   * the orders the user is told to check.
   */
  flagUnconfirmedLiveOrder: (order: string) => void;
  /** The user says they have checked their orders. */
  clearUnconfirmedLiveOrder: () => void;

  // General
  refreshAll: () => Promise<void>;
  setSelectedSymbol: (symbol: string | null) => void;
  setActiveTab: (tab: TradingState["activeTab"]) => void;
  clearError: () => void;
  reset: () => void;
}

// ============================================================================
// INITIAL STATE
// ============================================================================

const initialState: TradingState = {
  orders: [],
  openOrders: [],
  ordersLoad: "idle",
  positions: [],
  openPositions: [],
  positionSummary: null,
  signals: [],
  signalSummary: null,
  riskMetrics: null,
  riskSettings: null,
  tradeHistory: [],
  tradeStats: null,
  paperAccount: null,
  paperPositions: [],
  paperOrders: [],
  paperStatus: "idle",
  paperError: null,
  paperPositionsError: null,
  paperOrdersError: null,
  paperNotices: [],
  paperActionPending: false,
  unconfirmedLiveOrder: null,
  selectedSymbol: null,
  activeTab: "positions",
  isLoading: false,
  isRefreshing: false,
  error: null,
  lastUpdated: null,
};

// ============================================================================
// PAPER TRADING HELPERS
// ============================================================================

type Settled<T> = { ok: true; data: T } | { ok: false; message: string };

/** One request's outcome, whether it answered with a failure or threw. */
async function settle<T>(
  request: Promise<ApiResponse<T>>,
  fallback: string,
): Promise<Settled<T>> {
  try {
    const response = await request;
    if (response.success) return { ok: true, data: response.data as T };
    return { ok: false, message: response.error?.message ?? response.message ?? fallback };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : fallback };
  }
}

type StoreGet = () => TradingState & TradingActions;
type StoreSet = (partial: Partial<TradingState>) => void;

interface PaperActionMessages {
  /** The action may have gone through. */
  unconfirmed: string;
  /** The server refused it without saying why. */
  refused: string;
  /** It went through; the account it changed could not be reloaded. */
  unrefreshed: string;
}

let lastNoticeId = 0;

/** Adds a notice, replacing one that says the same thing. */
function addNotice(get: StoreGet, set: StoreSet, kind: PaperNotice["kind"], message: string) {
  const others = get().paperNotices.filter((n) => n.kind !== kind || n.message !== message);
  set({ paperNotices: [...others, { id: ++lastNoticeId, kind, message }] });
}

/**
 * Run a paper action, one at a time: every paper action, orders included,
 * waits on the same flag. Starting one drops the last one's refusal or reload
 * failure, never a warning that an earlier one may have gone through. Success
 * reloads what the server now has, and says so if that reload fails. A
 * refusal the server gave for certain (see refusedForCertain) changed nothing
 * and is returned for the caller to show. Anything else may have gone
 * through: a notice says so, shown in every state, a failed reload included;
 * then the account is reloaded to show what the server holds.
 */
async function runPaperAction<T>(
  get: StoreGet,
  set: StoreSet,
  send: () => Promise<ApiResponse<T>>,
  messages: PaperActionMessages,
): Promise<PaperActionOutcome> {
  if (get().paperActionPending) return { status: "busy" };
  set({
    paperNotices: get().paperNotices.filter((n) => n.kind === "unconfirmed"),
    paperActionPending: true,
  });
  try {
    const response = await send().catch(() => null);
    if (response?.success) {
      if ((await get().loadPaperTrading()) === "error") {
        addNotice(get, set, "unrefreshed", `${messages.unrefreshed} Reload to see it.`);
      }
      return { status: "done" };
    }
    if (response && refusedForCertain(response)) {
      return { status: "refused", message: refusalMessage(response, messages.refused) };
    }
    // Says nothing about the reload, which can fail for the same reason.
    addNotice(get, set, "unconfirmed", `${messages.unconfirmed} Check your account before trying again.`);
    await get().loadPaperTrading();
    return { status: "unconfirmed" };
  } finally {
    set({ paperActionPending: false });
  }
}

/** An action started from the screen, which shows its refusal too. */
async function paperAction<T>(
  get: StoreGet,
  set: StoreSet,
  send: () => Promise<ApiResponse<T>>,
  messages: PaperActionMessages,
): Promise<void> {
  const outcome = await runPaperAction(get, set, send, messages);
  if (outcome.status === "refused") addNotice(get, set, "refused", outcome.message);
}

// Loads can overlap (a reload after an action, a pull to refresh): only the
// newest is applied, and an older one answers with the newest one's result.
// An older answer used to land last and hide an order the user had just
// placed, inviting them to place it again.
let paperLoads = 0;
let newestPaperLoad: Promise<PaperLoad> = Promise.resolve("error");

// Live orders loads overlap the same way (the screen's own, the reload after
// an unconfirmed order): only the newest is applied.
let orderLoads = 0;

// ============================================================================
// STORE
// ============================================================================

export const useTradingStore = create<TradingState & TradingActions>(
  (set, get) => ({
    ...initialState,

    // =========================================================================
    // ORDERS
    // =========================================================================

    fetchOrders: async () => {
      const load = ++orderLoads;
      set({ isLoading: true, error: null, ordersLoad: "loading" });
      let failure = "Failed to fetch orders";
      try {
        const response = await tradingApi.getOrders();
        if (load !== orderLoads) return;
        if (response.success && response.data) {
          set({
            orders: toArray(response.data.orders),
            openOrders: toArray(response.data.openOrders),
            ordersLoad: "ready",
            lastUpdated: new Date().toISOString(),
          });
          return;
        }
        failure = response.error?.message ?? failure;
      } catch (error) {
        if (load !== orderLoads) return;
        if (error instanceof Error) failure = error.message;
      } finally {
        set({ isLoading: false });
      }
      // The client answers a failure rather than throwing it. The last list
      // stays, marked as possibly out of date: an empty one must not read as
      // "no orders" to a user checking whether an order went through.
      set({ ordersLoad: "failed", error: failure });
    },

    createOrder: async (order: OrderRequest) => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.createOrder(order);
        if (response.data?.order) {
          // Refresh orders after creation
          await get().fetchOrders();
          return { success: true };
        }
        return {
          success: false,
          error:
            response.data?.validation?.errors?.[0]?.message ||
            "Failed to create order",
        };
      } catch (error) {
        const errorMsg =
          error instanceof Error ? error.message : "Failed to create order";
        set({ error: errorMsg });
        return { success: false, error: errorMsg };
      } finally {
        set({ isLoading: false });
      }
    },

    cancelOrder: async (orderId: string) => {
      set({ isLoading: true, error: null });
      try {
        await tradingApi.cancelOrder(orderId);
        await get().fetchOrders();
      } catch (error) {
        set({
          error:
            error instanceof Error ? error.message : "Failed to cancel order",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    cancelAllOrders: async () => {
      set({ isLoading: true, error: null });
      try {
        await tradingApi.cancelAllOrders();
        await get().fetchOrders();
      } catch (error) {
        set({
          error:
            error instanceof Error ? error.message : "Failed to cancel orders",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    // =========================================================================
    // POSITIONS
    // =========================================================================

    fetchPositions: async () => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.getPositions();
        if (response.data) {
          set({
            positions: toArray(response.data.positions),
            openPositions: toArray(response.data.openPositions),
            positionSummary: response.data.summary,
            lastUpdated: new Date().toISOString(),
          });
        }
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Failed to fetch positions",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    closePosition: async (positionId: string, closePrice?: number) => {
      set({ isLoading: true, error: null });
      try {
        await tradingApi.closePosition(positionId, closePrice);
        await get().fetchPositions();
      } catch (error) {
        set({
          error:
            error instanceof Error ? error.message : "Failed to close position",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    closeAllPositions: async () => {
      set({ isLoading: true, error: null });
      try {
        await tradingApi.closeAllPositions();
        await get().fetchPositions();
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Failed to close positions",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    // =========================================================================
    // SIGNALS
    // =========================================================================

    fetchSignals: async () => {
      set({ isLoading: true, error: null });
      try {
        const [signalsRes, summaryRes] = await Promise.all([
          tradingApi.getActiveSignals({ limit: 50 }),
          tradingApi.getSignalSummary(),
        ]);

        if (signalsRes.data) {
          set({ signals: toArray(signalsRes.data?.signals) });
        }
        if (summaryRes.data) {
          set({
            signalSummary: {
              total: summaryRes.data.total,
              active: summaryRes.data.active,
              bySource: summaryRes.data.bySource,
              avgConfidence: summaryRes.data.avgConfidence,
            },
          });
        }
        set({ lastUpdated: new Date().toISOString() });
      } catch (error) {
        set({
          error:
            error instanceof Error ? error.message : "Failed to fetch signals",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    analyzeSymbol: async (symbol: string) => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.analyzeSymbol(symbol);
        if (response.data?.fusedSignal) {
          // Create a signal from the analysis
          const signal: TradingSignal = {
            id: `SIG-${Date.now()}`,
            symbol,
            timestamp: response.data.timestamp,
            source: "fused",
            type: "entry",
            side: response.data.fusedSignal.side,
            strength: response.data.fusedSignal.consensus,
            confidence: response.data.fusedSignal.confidence,
            status: "active",
          };
          return signal;
        }
        return null;
      } catch (error) {
        set({
          error:
            error instanceof Error ? error.message : "Failed to analyze symbol",
        });
        return null;
      } finally {
        set({ isLoading: false });
      }
    },

    cancelSignal: async (signalId: string) => {
      set({ isLoading: true, error: null });
      try {
        await tradingApi.cancelSignal(signalId);
        await get().fetchSignals();
      } catch (error) {
        set({
          error:
            error instanceof Error ? error.message : "Failed to cancel signal",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    // =========================================================================
    // RISK
    // =========================================================================

    fetchRiskMetrics: async () => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.getRiskMetrics();
        if (response.data) {
          set({
            riskMetrics: response.data,
            lastUpdated: new Date().toISOString(),
          });
        }
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Failed to fetch risk metrics",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    fetchRiskSettings: async () => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.getRiskSettings();
        if (response.data) {
          set({ riskSettings: response.data });
        }
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Failed to fetch risk settings",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    updateRiskSettings: async (settings: Partial<RiskSettings>) => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.updateRiskSettings(settings);
        if (response.data) {
          set({ riskSettings: response.data });
        }
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Failed to update risk settings",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    activateKillSwitch: async (reason: string) => {
      set({ isLoading: true, error: null });
      try {
        await tradingApi.activateKillSwitch(reason);
        await get().fetchRiskMetrics();
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Failed to activate kill switch",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    deactivateKillSwitch: async () => {
      set({ isLoading: true, error: null });
      try {
        await tradingApi.deactivateKillSwitch();
        await get().fetchRiskMetrics();
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Failed to deactivate kill switch",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    // =========================================================================
    // TRADE HISTORY
    // =========================================================================

    fetchTradeHistory: async (params) => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.getTradeHistory(params);
        if (response.data) {
          set({
            tradeHistory: toArray(response.data.trades),
            tradeStats: response.data.stats,
            lastUpdated: new Date().toISOString(),
          });
        }
      } catch (error) {
        set({
          tradeHistory: [],
          tradeStats: null,
          error:
            error instanceof Error
              ? error.message
              : "Failed to fetch trade history",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    fetchTradeStats: async (period) => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.getTradingStats(period);
        if (response.data) {
          set({ tradeStats: response.data });
        }
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Failed to fetch trade stats",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    // =========================================================================
    // PAPER TRADING
    // =========================================================================

    // Paper trading shows what the server returned and nothing else. It used
    // to invent a $85,432.50 account when the API failed, then (after that
    // was removed) a $100,000 one on every load: the account it read had no
    // balance or equity fields, and positions and orders were never fetched.

    loadPaperTrading: () => {
      const load = ++paperLoads;
      const run = (async (): Promise<PaperLoad> => {
        set({ paperStatus: "loading", paperError: null });
        const account = await settle(
          tradingApi.getPaperAccount(),
          "Couldn't load your paper trading account.",
        );
        if (load !== paperLoads) return newestPaperLoad;
        if (!account.ok) {
          set({
            paperStatus: "error",
            paperError: account.message,
            paperAccount: null,
            paperPositions: [],
            paperOrders: [],
          });
          return "error";
        }
        if (account.data === null) {
          set({
            paperStatus: "missing",
            paperAccount: null,
            paperPositions: [],
            paperOrders: [],
            paperPositionsError: null,
            paperOrdersError: null,
          });
          return "missing";
        }

        const [positions, orders] = await Promise.all([
          settle(tradingApi.getPaperPositions(), "Couldn't load your positions."),
          settle(tradingApi.getPaperOrders(), "Couldn't load your orders."),
        ]);
        if (load !== paperLoads) return newestPaperLoad;
        set({
          paperStatus: "ready",
          paperAccount: account.data,
          paperPositions: positions.ok ? toArray<PaperPosition>(positions.data) : [],
          paperPositionsError: positions.ok ? null : positions.message,
          paperOrders: orders.ok ? toArray<PaperOrder>(orders.data) : [],
          paperOrdersError: orders.ok ? null : orders.message,
        });
        return "ready";
      })();
      newestPaperLoad = run;
      return run;
    },

    refreshPaperTrading: async () => {
      const answered = new Set(
        get().paperNotices.filter((n) => n.kind !== "unconfirmed").map((n) => n.id),
      );
      if ((await get().loadPaperTrading()) === "error") return;
      set({ paperNotices: get().paperNotices.filter((n) => !answered.has(n.id)) });
    },

    createPaperAccount: async () => {
      await paperAction(get, set, () => tradingApi.createPaperAccount(), {
        unconfirmed: "We couldn't confirm your account was created.",
        refused: "Your paper account wasn't opened.",
        unrefreshed: "Your paper account was opened, but couldn't be loaded.",
      });
    },

    resetPaperAccount: async () => {
      await paperAction(get, set, () => tradingApi.resetPaperAccount(), {
        unconfirmed: "We couldn't confirm the reset.",
        refused: "The account wasn't reset.",
        unrefreshed: "The account was reset, but couldn't be reloaded.",
      });
    },

    closePaperPosition: async (positionId: string) => {
      await paperAction(get, set, () => tradingApi.closePaperPosition(positionId), {
        unconfirmed: "We couldn't confirm the position closed.",
        refused: "The position wasn't closed.",
        unrefreshed: "The position was closed, but your account couldn't be reloaded.",
      });
    },

    cancelPaperOrder: async (orderId: string) => {
      await paperAction(get, set, () => tradingApi.cancelPaperOrder(orderId), {
        unconfirmed: "We couldn't confirm the cancellation.",
        refused: "The order wasn't cancelled.",
        unrefreshed: "The order was cancelled, but your account couldn't be reloaded.",
      });
    },

    placePaperOrder: async (order: PaperOrderRequest) => {
      const outcome = await runPaperAction(get, set, () => tradingApi.placePaperOrder(order), {
        unconfirmed: "We couldn't confirm this order.",
        refused: "The order was refused.",
        unrefreshed: "The order was placed, but your account couldn't be reloaded.",
      });
      // The engine prefixes each refusal; the sheet presents it as one already.
      return outcome.status === "refused"
        ? { status: "refused", message: outcome.message.replace(/^Order validation failed: /, "") }
        : outcome;
    },

    dismissPaperNotice: (id: number) => {
      set({ paperNotices: get().paperNotices.filter((n) => n.id !== id) });
    },

    flagUnconfirmedLiveOrder: (order: string) => {
      set({ unconfirmedLiveOrder: order });
      // The user is told to check their orders: what they check must be asked
      // for now (or say it couldn't load), not the list from before the order.
      void get().fetchOrders();
    },

    clearUnconfirmedLiveOrder: () => {
      set({ unconfirmedLiveOrder: null });
    },

    // =========================================================================
    // GENERAL
    // =========================================================================

    refreshAll: async () => {
      set({ isRefreshing: true });
      try {
        await Promise.all([
          get().fetchOrders(),
          get().fetchPositions(),
          get().fetchSignals(),
          get().fetchRiskMetrics(),
        ]);
      } finally {
        set({ isRefreshing: false });
      }
    },

    setSelectedSymbol: (symbol) => {
      set({ selectedSymbol: symbol });
    },

    setActiveTab: (tab) => {
      set({ activeTab: tab });
    },

    clearError: () => {
      set({ error: null });
    },

    reset: () => {
      // An orders load still in flight belongs to the state being dropped.
      orderLoads += 1;
      set(initialState);
    },
  }),
);

// ============================================================================
// SELECTORS
// ============================================================================

export const selectOrders = (state: TradingState) => state.orders;
export const selectOpenOrders = (state: TradingState) => state.openOrders;
export const selectPositions = (state: TradingState) => state.positions;
export const selectOpenPositions = (state: TradingState) => state.openPositions;
export const selectPositionSummary = (state: TradingState) =>
  state.positionSummary;
export const selectSignals = (state: TradingState) => state.signals;
export const selectRiskMetrics = (state: TradingState) => state.riskMetrics;
export const selectRiskSettings = (state: TradingState) => state.riskSettings;
export const selectTradeHistory = (state: TradingState) => state.tradeHistory;
export const selectTradeStats = (state: TradingState) => state.tradeStats;
export const selectPaperAccount = (state: TradingState) => state.paperAccount;
export const selectIsLoading = (state: TradingState) => state.isLoading;
export const selectError = (state: TradingState) => state.error;

export const selectTotalUnrealizedPL = (state: TradingState) =>
  state.openPositions.reduce((sum, p) => sum + p.unrealizedPL, 0);

export const selectTotalMarketValue = (state: TradingState) =>
  state.openPositions.reduce((sum, p) => sum + p.marketValue, 0);

export const selectHighConfidenceSignals = (state: TradingState) =>
  state.signals.filter((s) => s.confidence > 0.8);

export default useTradingStore;
