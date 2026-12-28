/**
 * Every strategy a person can open: the built-in library, which lives in code,
 * and the rows of the strategy_library table.
 */

import { supabaseAdmin } from "@/lib/supabase/server";
import type { BacktestStrategy } from "../backtesting/backtest-engine";
import { STRATEGY_LIBRARY } from "./library";
import type { StrategyDefinition } from "./strategy-types";

export interface StrategyLibraryRow {
  id: string;
  user_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  category: string;
  config: Record<string, unknown>;
  risk_params: Record<string, unknown> | null;
  is_system: boolean;
  is_public: boolean;
  is_active: boolean;
  usage_count?: number;
  backtest_results?: Record<string, unknown> | null;
  degradation_factor?: number | null;
  created_at?: string;
  updated_at?: string;
}

// strategy_library is not in the generated Database types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const strategyLib = () => supabaseAdmin.from("strategy_library") as any;

/** Needs prices from inside the day, and backtests here run on daily prices. */
const NEEDS_INTRADAY_PRICES = new Set(["opening-range-breakout"]);

/** The metadata's return and drawdown ranges stay out: nobody measured them. */
function toRow({ id, strategy, metadata }: StrategyDefinition): StrategyLibraryRow {
  return {
    id,
    user_id: null,
    name: strategy.name,
    slug: id,
    description: strategy.description ?? null,
    category: metadata.category,
    config: { ...strategy },
    risk_params: {
      riskLevel: metadata.riskLevel,
      timeframe: metadata.timeframe,
      indicators: metadata.indicators,
      idealConditions: metadata.idealConditions,
      suggestedSymbols: metadata.suggestedSymbols ?? [],
    },
    is_system: true,
    is_public: true,
    is_active: true,
  };
}

export const BUILT_IN_STRATEGIES: readonly StrategyLibraryRow[] = STRATEGY_LIBRARY.filter(
  ({ id }) => !NEEDS_INTRADAY_PRICES.has(id),
).map(toRow);

export function searchBuiltIn(filters: {
  category: string | null;
  search: string | null;
}): StrategyLibraryRow[] {
  const words = filters.search?.toLowerCase();
  return BUILT_IN_STRATEGIES.filter(
    (row) =>
      (!filters.category || row.category === filters.category) &&
      (!words || `${row.name}\n${row.description}`.toLowerCase().includes(words)),
  );
}

export const isBuiltIn = (id: string): boolean =>
  BUILT_IN_STRATEGIES.some((row) => row.id === id);

/**
 * One strategy, if this person may see it: theirs, a system one, or one its
 * owner shared. Reads run as the service role, so this check is the only one.
 */
export async function findVisibleStrategy(
  id: string,
  userId: string,
): Promise<StrategyLibraryRow | null> {
  const builtIn = BUILT_IN_STRATEGIES.find((row) => row.id === id);
  if (builtIn) return builtIn;

  // idor-audit: cross-user — a shared strategy is another person's row; `visible` below decides
  const { data, error }: { data: StrategyLibraryRow | null; error: unknown } =
    await strategyLib().select("*").eq("id", id).single();
  if (error || !data) return null;

  const visible =
    data.user_id === userId || data.is_system || (data.is_public && data.is_active);
  return visible ? data : null;
}

/** The rules to run, carrying the strategy's own name when the config has none. */
export function configOf(row: StrategyLibraryRow): BacktestStrategy {
  const config = row.config as unknown as BacktestStrategy;
  return { ...config, name: config.name || row.name };
}
