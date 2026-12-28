/**
 * Fynvita Credit Balance Store
 *
 * Zustand store for credit balance, purchase, and transaction history.
 * Separate from creditStore which handles credit scores/monitoring.
 */

import { create } from "zustand";
import { api } from "../services/api/client";

// ============================================================================
// TYPES
// ============================================================================

/**
 * What GET /api/credits/balance returns: `balance` is the whole account row
 * (src/lib/credits/types.ts CreditBalance), not a number.
 */
export interface CreditBalanceData {
  balance: {
    creditBalance: number;
    subscriptionAllowance: number;
    purchasedCredits: number;
    usedThisPeriod: number;
    /** When the plan's credits renew. */
    periodEnd?: string;
  };
  usage: {
    thisMonth: number;
    /** Every credit ever used. Not an allowance. */
    total: number;
  };
}

/** An answer whose credits are not a number is not a balance of 0. */
function isBalance(
  data: CreditBalanceData | undefined,
): data is CreditBalanceData {
  return (
    Number.isFinite(data?.balance?.creditBalance) &&
    Number.isFinite(data?.balance?.usedThisPeriod)
  );
}

export interface CreditTransaction {
  id: string;
  actionType: string;
  creditsConsumed: number;
  creditsAdded: number;
  balanceAfter: number;
  createdAt: string;
  metadata: Record<string, unknown>;
}

type CreditPackType = "starter" | "value" | "power";

interface CreditBalanceState {
  balance: CreditBalanceData | null;
  transactions: CreditTransaction[];
  loading: boolean;
  /** The balance read that failed. */
  error: string | null;
  historyLoading: boolean;
  /** The history read that failed; the balance may still be good. */
  historyError: string | null;
}

interface CreditBalanceActions {
  fetchBalance: () => Promise<void>;
  fetchHistory: (limit?: number, offset?: number) => Promise<void>;
  purchasePack: (
    packType: CreditPackType,
  ) => Promise<{ success: boolean; checkoutUrl?: string; error?: string }>;
  clearError: () => void;
  resetStore: () => void;
}

// ============================================================================
// INITIAL STATE
// ============================================================================

const initialState: CreditBalanceState = {
  balance: null,
  transactions: [],
  loading: false,
  error: null,
  historyLoading: false,
  historyError: null,
};

// ============================================================================
// STORE
// ============================================================================

export const useCreditBalanceStore = create<
  CreditBalanceState & CreditBalanceActions
>((set) => ({
  ...initialState,

  fetchBalance: async () => {
    set({ loading: true, error: null });
    try {
      const res = await api.get<CreditBalanceData>("/credits/balance");
      if (!res.success) {
        throw new Error(
          res.error?.message ?? res.message ?? "Failed to fetch credit balance",
        );
      }
      if (!isBalance(res.data)) {
        throw new Error("Failed to fetch credit balance");
      }
      set({ balance: res.data });
    } catch (error) {
      set({
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch credit balance",
      });
    } finally {
      set({ loading: false });
    }
  },

  fetchHistory: async (limit = 50, offset = 0) => {
    set({ historyLoading: true, historyError: null });
    try {
      const res = await api.get<{ transactions: CreditTransaction[] }>(
        `/credits/history?limit=${limit}&offset=${offset}`,
      );
      if (!res.success) {
        throw new Error(
          res.error?.message ?? res.message ?? "Failed to fetch credit history",
        );
      }
      const items: CreditTransaction[] = res.data?.transactions ?? [];

      if (offset === 0) {
        set({ transactions: items });
      } else {
        set((state) => ({
          transactions: [...state.transactions, ...items],
        }));
      }
    } catch (error) {
      set({
        historyError:
          error instanceof Error
            ? error.message
            : "Failed to fetch credit history",
      });
    } finally {
      set({ historyLoading: false });
    }
  },

  purchasePack: async (packType) => {
    set({ loading: true });
    try {
      // POST /api/credits/purchase opens a checkout and returns its address,
      // { checkoutUrl, sessionId }. Nothing is bought yet. One request, now or
      // not at all: a queued or repeated one opens a checkout nobody asked for.
      const res = await api.post<{ checkoutUrl: string; sessionId: string }>(
        "/credits/purchase",
        { packType },
        { offlineSupport: false, retryCount: 0 },
      );

      if (!res.success) {
        throw new Error(res.error?.message ?? res.message ?? "Purchase failed");
      }
      if (!res.data?.checkoutUrl) {
        throw new Error("Checkout could not be opened");
      }

      return { success: true, checkoutUrl: res.data.checkoutUrl };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Purchase failed";
      return { success: false, error: message };
    } finally {
      set({ loading: false });
    }
  },

  clearError: () => set({ error: null }),

  resetStore: () => set(initialState),
}));

// ============================================================================
// SELECTORS
// ============================================================================

export const selectBalance = (state: CreditBalanceState) => state.balance;
export const selectTransactions = (state: CreditBalanceState) =>
  state.transactions;
export const selectCreditLoading = (state: CreditBalanceState) => state.loading;
export const selectCreditError = (state: CreditBalanceState) => state.error;

/** The share of this period's credits still left, 0 to 100, as on the web. */
export const selectRemainingPercent = (
  state: CreditBalanceState,
): number | null => {
  if (!state.balance) return null;
  const { creditBalance, usedThisPeriod } = state.balance.balance;
  const total = creditBalance + usedThisPeriod;
  return total > 0 ? Math.round((creditBalance / total) * 100) : 0;
};

/** Under a fifth of this period's credits left, the web's threshold. */
export const selectIsLow = (state: CreditBalanceState): boolean => {
  const remaining = selectRemainingPercent(state);
  return remaining !== null && remaining < 20;
};

export default useCreditBalanceStore;
