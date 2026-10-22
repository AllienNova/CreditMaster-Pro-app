/**
 * Trading Store
 *
 * Zustand store for trading state management
 */

import { create } from "zustand";
import { toArray } from "./toArray";
import tradingApi, {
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
} from "../services/api/trading";

// ============================================================================
// TYPES
// ============================================================================

export interface CreateOrderResult {
  success: boolean;
  error?: string;
}

interface TradingState {
  // Orders
  orders: Order[];
  openOrders: Order[];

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

  // Paper Trading
  paperAccount: PaperAccount | null;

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
  fetchPaperAccount: () => Promise<void>;
  resetPaperAccount: (initialBalance?: number) => Promise<void>;
  closePaperPosition: (positionId: string) => Promise<void>;
  cancelPaperOrder: (orderId: string) => Promise<void>;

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
  selectedSymbol: null,
  activeTab: "positions",
  isLoading: false,
  isRefreshing: false,
  error: null,
  lastUpdated: null,
};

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
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.getOrders();
        if (response.data) {
          set({
            orders: toArray(response.data.orders),
            openOrders: toArray(response.data.openOrders),
            lastUpdated: new Date().toISOString(),
          });
        }
      } catch (error) {
        set({
          error:
            error instanceof Error ? error.message : "Failed to fetch orders",
        });
      } finally {
        set({ isLoading: false });
      }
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

    // Paper trading. Every action used to "succeed" locally when the API
    // failed: a $85,432.50 account with AAPL/NVDA positions was invented,
    // and close/cancel/reset changed local state as if the server had agreed.
    // Failures now leave state untouched and set `error` for the screen.

    fetchPaperAccount: async () => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.getPaperAccount();
        if (response.success && response.data) {
          set({ paperAccount: response.data });
        } else {
          set({
            error:
              response.error?.message ?? "Couldn't load your paper trading account.",
          });
        }
      } catch (error) {
        set({
          error:
            error instanceof Error
              ? error.message
              : "Couldn't load your paper trading account.",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    resetPaperAccount: async (initialBalance = 100000) => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.resetPaperAccount(initialBalance);
        if (response.success && response.data) {
          set({ paperAccount: response.data });
        } else {
          set({ error: response.error?.message ?? "Couldn't reset the account." });
        }
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : "Couldn't reset the account.",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    closePaperPosition: async (positionId: string) => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.closePaperPosition(positionId);
        if (response && response.success === false) {
          set({ error: response.error?.message ?? "Couldn't close the position." });
          return;
        }
        await get().fetchPaperAccount();
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : "Couldn't close the position.",
        });
      } finally {
        set({ isLoading: false });
      }
    },

    cancelPaperOrder: async (orderId: string) => {
      set({ isLoading: true, error: null });
      try {
        const response = await tradingApi.cancelPaperOrder(orderId);
        if (response && response.success === false) {
          set({ error: response.error?.message ?? "Couldn't cancel the order." });
          return;
        }
        await get().fetchPaperAccount();
      } catch (error) {
        set({
          error: error instanceof Error ? error.message : "Couldn't cancel the order.",
        });
      } finally {
        set({ isLoading: false });
      }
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
