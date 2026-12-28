/**
 * Marketplace store.
 *
 * Every list is kept under its own category. The marketplace screens sit on one
 * stack, and with a single shared `products` array the screen underneath showed
 * the rows, or the error, of the screen on top.
 */

import { create } from "zustand";
import marketplaceApi, {
  type MarketplaceProduct,
  type MarketplaceProvider,
  type MarketplaceTradeline,
  type WithSeller,
} from "../services/api/marketplace";
import type { ApiResponse } from "../services/api/types";

// ============================================================================
// TYPES
// ============================================================================

export interface Section<T> {
  items: T[];
  /** True until the first answer, so "not asked yet" never reads as "none". */
  isLoading: boolean;
  /** Set when the read failed. `items` is then empty and means nothing. */
  error: string | null;
}

interface MarketplaceState {
  providers: Record<string, Section<MarketplaceProvider>>;
  products: Record<string, Section<WithSeller<MarketplaceProduct>>>;
  tradelines: Section<WithSeller<MarketplaceTradeline>>;
}

interface MarketplaceActions {
  fetchProviders: (category: string) => Promise<void>;
  fetchProducts: (category: string) => Promise<void>;
  fetchTradelines: () => Promise<void>;
  reset: () => void;
}

// ============================================================================
// HELPERS
// ============================================================================

const PENDING: Section<never> = { items: [], isLoading: true, error: null };

const initialState: MarketplaceState = {
  providers: {},
  products: {},
  tradelines: PENDING,
};

async function read<T>(
  request: () => Promise<ApiResponse<T[]>>,
): Promise<Section<T>> {
  try {
    const res = await request();
    if (res.success && res.data) {
      return { items: res.data, isLoading: false, error: null };
    }
    return {
      items: [],
      isLoading: false,
      error: res.error?.message || "The list could not be read",
    };
  } catch (error) {
    return {
      items: [],
      isLoading: false,
      error:
        error instanceof Error ? error.message : "The list could not be read",
    };
  }
}

// ============================================================================
// STORE
// ============================================================================

export const useMarketplaceStore = create<
  MarketplaceState & MarketplaceActions
>((set) => ({
  ...initialState,

  fetchProviders: async (category) => {
    const put = (section: Section<MarketplaceProvider>) =>
      set((state) => ({
        providers: { ...state.providers, [category]: section },
      }));
    put(PENDING);
    put(await read(() => marketplaceApi.getProviders(category)));
  },

  fetchProducts: async (category) => {
    const put = (section: Section<WithSeller<MarketplaceProduct>>) =>
      set((state) => ({
        products: { ...state.products, [category]: section },
      }));
    put(PENDING);
    put(await read(() => marketplaceApi.getProducts(category)));
  },

  fetchTradelines: async () => {
    set({ tradelines: PENDING });
    set({ tradelines: await read(() => marketplaceApi.getTradelines()) });
  },

  reset: () => set(initialState),
}));

/** The section for a category, or a pending one before the first request. */
export function sectionFor<T>(
  sections: Record<string, Section<T>>,
  category: string,
): Section<T> {
  return sections[category] ?? PENDING;
}

export default useMarketplaceStore;
