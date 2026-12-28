/**
 * Backtest API Route
 *
 * POST — Run a backtest against historical data
 *        Actions: "run" (standard backtest), "walk-forward" (walk-forward optimization)
 * GET  — Fetch backtest results for the user
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";
import type { JWTUser } from "@/lib/auth/jwt-validation";
import { supabaseAdmin } from "@/lib/supabase/server";
import {
  createBacktestEngine,
  MIN_WARM_UP_BARS,
  type BacktestResult,
  type BacktestStrategy,
} from "@/lib/trading/backtesting/backtest-engine";
import { validateStrategy } from "@/lib/trading/strategies/strategy-validator";
import {
  configOf,
  findVisibleStrategy,
} from "@/lib/trading/strategies/strategy-store";
import { marketDataService } from "@/lib/investments/market-data-service";
import type { OHLCV } from "@/lib/trading/charts/technical-indicators";
import { AssetType, TimeInterval } from "@/lib/investments/types/market-data.types";
import { creditService, CREDIT_COSTS } from "@/lib/credits";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- table not in generated types yet
const backtestTable = (): any => supabaseAdmin.from("backtest_results");

// ============================================================================
// GET — Fetch user's backtest results
// ============================================================================

export const GET = withAuth(async (request: NextRequest, user: JWTUser) => {
  try {
    const params = request.nextUrl.searchParams;
    const strategyName = params.get("strategy");
    const symbol = params.get("symbol");
    const limit = Math.min(parseInt(params.get("limit") || "20", 10), 100);
    const offset = parseInt(params.get("offset") || "0", 10);

    let query = backtestTable()
      .select("*", { count: "exact" })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (strategyName) {
      // People type part of a name; % and _ in it are letters, not wildcards.
      const part = strategyName.replace(/[\\%_]/g, "\\$&");
      query = query.ilike("strategy_name", `%${part}%`);
    }

    if (symbol) {
      query = query.contains("symbols", JSON.stringify([symbol]));
    }

    const { data, count, error } = await query;

    if (error) {
      console.error("[trading/backtest] GET error:", error);
      return NextResponse.json(
        { error: "Failed to fetch backtest results", message: error.message },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      data: data ?? [],
      count: count ?? 0,
      limit,
      offset,
    });
  } catch (err) {
    console.error("[trading/backtest] GET error:", err);
    return NextResponse.json(
      {
        error: "Failed to fetch backtest results",
        message: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 },
    );
  }
});

// ============================================================================
// POST — Run backtest
// ============================================================================

export const POST = withAuth(async (request: NextRequest, user: JWTUser) => {
  try {
    const body = await request.json();
    const { action } = body as { action?: string };

    switch (action) {
      case "run":
        return await handleRunBacktest(body, user);
      case "walk-forward":
        return await handleWalkForward(body, user);
      default:
        return NextResponse.json(
          { error: "Invalid action. Must be 'run' or 'walk-forward'" },
          { status: 400 },
        );
    }
  } catch (err) {
    if (err instanceof PricesUnavailableError) {
      return NextResponse.json(
        { error: err.message, code: "PRICES_UNAVAILABLE" },
        { status: 503 },
      );
    }
    console.error("[trading/backtest] POST error:", err);
    return NextResponse.json(
      {
        error: "Failed to run backtest",
        message: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 },
    );
  }
});

// ============================================================================
// HANDLERS
// ============================================================================

async function handleRunBacktest(
  body: Record<string, unknown>,
  user: JWTUser,
): Promise<NextResponse> {
  const {
    strategy,
    strategyId,
    symbols,
    startDate,
    endDate,
    initialCapital,
  } = body as {
    strategy?: BacktestStrategy;
    strategyId?: string;
    symbols?: string[];
    startDate?: string;
    endDate?: string;
    initialCapital?: number;
  };

  // Must have either inline strategy or strategyId
  let strategyConfig: BacktestStrategy | undefined = strategy;

  if (!strategyConfig && strategyId) {
    const row = await findVisibleStrategy(strategyId, user.id);
    if (!row) {
      return NextResponse.json(
        { error: "Strategy not found" },
        { status: 404 },
      );
    }
    strategyConfig = configOf(row);
  }

  if (!strategyConfig) {
    return NextResponse.json(
      { error: "Either strategy or strategyId is required" },
      { status: 400 },
    );
  }

  // Validate the strategy
  const validation = validateStrategy(strategyConfig);
  if (!validation.valid) {
    return NextResponse.json(
      {
        error: "Invalid strategy configuration",
        details: validation.errors,
        warnings: validation.warnings,
      },
      { status: 400 },
    );
  }

  if (!symbols || !Array.isArray(symbols) || symbols.length === 0) {
    return NextResponse.json(
      { error: "symbols array is required" },
      { status: 400 },
    );
  }

  if (
    symbols.length > MAX_SYMBOLS ||
    !symbols.every((s) => typeof s === "string" && SYMBOL.test(s))
  ) {
    return NextResponse.json(
      { error: `symbols must be 1 to ${MAX_SYMBOLS} stock symbols like AAPL` },
      { status: 400 },
    );
  }

  const period = readPeriod(startDate, endDate);
  if (!period) {
    return NextResponse.json(
      { error: "startDate must be a date before endDate" },
      { status: 400 },
    );
  }

  const capital = initialCapital ?? 100000;
  if (typeof capital !== "number" || capital <= 0) {
    return NextResponse.json(
      { error: "initialCapital must be a positive number" },
      { status: 400 },
    );
  }

  // Credit check before expensive backtest execution
  const backtestAction = "backtest_standard" as const;
  const backtestCost = CREDIT_COSTS[backtestAction];
  const hasBacktestCredits = await creditService.checkSufficientCredits(user.id, backtestCost);
  if (!hasBacktestCredits) {
    return NextResponse.json(
      {
        success: false,
        error: "Insufficient credits",
        code: "INSUFFICIENT_CREDITS",
        required: backtestCost,
        action: backtestAction,
      },
      { status: 402 },
    );
  }

  const engine = createBacktestEngine({ initialCapital: capital, ...period });

  const results: BacktestResult[] = [];
  for (const symbol of symbols) {
    const bars = await fetchPrices(symbol, period.startDate);
    if (countTestedDays(bars, period) < MIN_TESTED_DAYS) {
      return NextResponse.json(
        {
          error: `There aren't enough past prices for ${symbol} to test this period. You weren't charged.`,
          code: "NOT_ENOUGH_PRICES",
        },
        { status: 422 },
      );
    }
    engine.loadData(symbol, bars);
    results.push(await engine.runBacktest(symbol, strategyConfig));
  }

  const { error: saveError } = await backtestTable().insert(
    results.map((result) => ({
      user_id: user.id,
      strategy_name: strategyConfig.name,
      strategy_config: strategyConfig as unknown as Record<string, unknown>,
      start_date: dayOf(result.equityCurve[0]?.date ?? period.startDate),
      end_date: dayOf(result.equityCurve.at(-1)?.date ?? period.endDate),
      initial_capital: capital,
      symbols: [result.symbol],
      total_return: result.totalReturn,
      annualized_return: result.annualizedReturn ?? null,
      sharpe_ratio: result.sharpeRatio,
      sortino_ratio: result.sortinoRatio ?? null,
      max_drawdown: result.maxDrawdown,
      win_rate: result.winRate,
      // No losing trades makes this infinite, which the column can't hold.
      profit_factor: Number.isFinite(result.profitFactor) ? result.profitFactor : null,
      total_trades: result.totalTrades,
      equity_curve: result.equityCurve,
      trades: result.trades,
      monthly_returns: result.monthlyReturns ?? null,
    })),
  );
  if (saveError) {
    console.error("[trading/backtest] results not saved:", saveError);
  }

  // Deduct credits after successful backtest
  try {
    await creditService.deductCredits(user.id, backtestAction, {
      symbols,
      strategyName: strategyConfig.name,
    });
  } catch (deductErr) {
    console.error("[Credits] Failed to deduct for backtest:", deductErr);
  }

  return NextResponse.json({
    success: true,
    data: {
      results,
      saved: !saveError,
      dataSource: "live",
      summary: {
        symbols,
        strategyName: strategyConfig.name,
        initialCapital: capital,
        avgReturn:
          results.reduce((s, r) => s + r.totalReturn, 0) / results.length,
        avgSharpe:
          results.reduce((s, r) => s + r.sharpeRatio, 0) / results.length,
        avgDrawdown:
          results.reduce((s, r) => s + r.maxDrawdown, 0) / results.length,
        totalTrades: results.reduce((s, r) => s + r.totalTrades, 0),
      },
      warnings: validation.warnings,
    },
  });
}

async function handleWalkForward(
  body: Record<string, unknown>,
  user: JWTUser,
): Promise<NextResponse> {
  const {
    strategy,
    strategyId,
    symbol,
    windows,
    inSampleRatio,
    initialCapital,
    startDate,
    endDate,
  } = body as {
    strategy?: BacktestStrategy;
    strategyId?: string;
    symbol?: string;
    windows?: number;
    inSampleRatio?: number;
    initialCapital?: number;
    startDate?: string;
    endDate?: string;
  };

  // Resolve strategy
  let strategyConfig: BacktestStrategy | undefined = strategy;

  if (!strategyConfig && strategyId) {
    const row = await findVisibleStrategy(strategyId, user.id);
    if (!row) {
      return NextResponse.json(
        { error: "Strategy not found" },
        { status: 404 },
      );
    }
    strategyConfig = configOf(row);
  }

  if (!strategyConfig) {
    return NextResponse.json(
      { error: "Either strategy or strategyId is required" },
      { status: 400 },
    );
  }

  if (!symbol || typeof symbol !== "string") {
    return NextResponse.json(
      { error: "symbol is required for walk-forward analysis" },
      { status: 400 },
    );
  }

  if (!SYMBOL.test(symbol)) {
    return NextResponse.json(
      { error: "symbol must be a stock symbol like AAPL" },
      { status: 400 },
    );
  }

  const capital = initialCapital ?? 100000;
  const numWindows = windows ?? 5;
  const ratio = inSampleRatio ?? 0.7;

  if (numWindows < 2 || numWindows > 20) {
    return NextResponse.json(
      { error: "windows must be between 2 and 20" },
      { status: 400 },
    );
  }

  if (ratio <= 0 || ratio >= 1) {
    return NextResponse.json(
      { error: "inSampleRatio must be between 0 and 1 (exclusive)" },
      { status: 400 },
    );
  }

  // Credit check before expensive walk-forward execution
  const wfAction = "backtest_standard" as const;
  const wfCost = CREDIT_COSTS[wfAction];
  const hasWfCredits = await creditService.checkSufficientCredits(user.id, wfCost);
  if (!hasWfCredits) {
    return NextResponse.json(
      {
        success: false,
        error: "Insufficient credits",
        code: "INSUFFICIENT_CREDITS",
        required: wfCost,
        action: wfAction,
      },
      { status: 402 },
    );
  }

  // Each window needs about 200 trading days, roughly 300 calendar days.
  const windowsStart = new Date(Date.now() - numWindows * 300 * DAY_MS);
  const period = readPeriod(startDate ?? windowsStart.toISOString(), endDate);
  if (!period) {
    return NextResponse.json(
      { error: "startDate must be a date before endDate" },
      { status: 400 },
    );
  }
  const engine = createBacktestEngine({ initialCapital: capital, ...period });
  engine.loadData(symbol, await fetchPrices(symbol, period.startDate));

  const result = await engine.runWalkForward(
    symbol,
    strategyConfig,
    numWindows,
    ratio,
  );

  // Persist the walk-forward summary as a backtest result
  const { error: saveError } = await backtestTable().insert({
    user_id: user.id,
    strategy_name: `${strategyConfig.name} (Walk-Forward)`,
    strategy_config: {
      ...strategyConfig,
      walkForward: { windows: numWindows, inSampleRatio: ratio },
    } as unknown as Record<string, unknown>,
    start_date: dayOf(period.startDate),
    end_date: dayOf(period.endDate),
    initial_capital: capital,
    symbols: [symbol],
    total_return: result.outOfSampleResults.length > 0
      ? result.outOfSampleResults.reduce((s, r) => s + r.totalReturn, 0) /
        result.outOfSampleResults.length
      : 0,
    sharpe_ratio: result.outOfSampleResults.length > 0
      ? result.outOfSampleResults.reduce((s, r) => s + r.sharpeRatio, 0) /
        result.outOfSampleResults.length
      : 0,
    max_drawdown: result.outOfSampleResults.length > 0
      ? // The worst window: drawdown is a positive percent.
        Math.max(...result.outOfSampleResults.map((r) => r.maxDrawdown))
      : 0,
    win_rate: result.outOfSampleResults.length > 0
      ? result.outOfSampleResults.reduce((s, r) => s + r.winRate, 0) /
        result.outOfSampleResults.length
      : 0,
    total_trades: result.outOfSampleResults.reduce(
      (s, r) => s + r.totalTrades,
      0,
    ),
  });

  if (saveError) {
    console.error("[trading/backtest] walk-forward not saved:", saveError);
  }

  // Deduct credits after successful walk-forward
  try {
    await creditService.deductCredits(user.id, wfAction, {
      symbol,
      strategyName: strategyConfig.name,
      windows: numWindows,
    });
  } catch (deductErr) {
    console.error("[Credits] Failed to deduct for walk-forward:", deductErr);
  }

  return NextResponse.json({
    success: true,
    data: {
      robustnessScore: result.robustnessScore,
      optimizedParams: result.optimizedParams,
      inSampleResults: result.inSampleResults.map(summarizeResult),
      outOfSampleResults: result.outOfSampleResults.map(summarizeResult),
      windows: numWindows,
      inSampleRatio: ratio,
      symbol,
      saved: !saveError,
      dataSource: "live",
    },
  });
}

// ============================================================================
// HELPERS
// ============================================================================

const DAY_MS = 86_400_000;
const MAX_SYMBOLS = 5;
const SYMBOL = /^[A-Z][A-Z.-]{0,9}$/;
/** Fewer tested days than this say nothing about a strategy. */
const MIN_TESTED_DAYS = 20;
/** Calendar days before the start that cover a 200-day average. */
const WARM_UP_DAYS = 300;

interface Period {
  startDate: Date;
  endDate: Date;
}

class PricesUnavailableError extends Error {
  constructor(symbol: string, cause: unknown) {
    super(`We couldn't get past prices for ${symbol}. You weren't charged. Try again later.`, {
      cause,
    });
    this.name = "PricesUnavailableError";
  }
}

const dayOf = (date: Date | string): string => new Date(date).toISOString().slice(0, 10);

/** The dates to test, the last year by default, or null when they make no sense. */
function readPeriod(start?: string, end?: string): Period | null {
  const endDate = end ? new Date(end) : new Date();
  const startDate = start ? new Date(start) : new Date(endDate.getTime() - 365 * DAY_MS);
  return startDate < endDate ? { startDate, endDate } : null;
}

function countTestedDays(bars: OHLCV[], { startDate, endDate }: Period): number {
  return bars.filter(
    (bar, i) =>
      i >= MIN_WARM_UP_BARS &&
      bar.timestamp >= startDate.getTime() &&
      bar.timestamp <= endDate.getTime(),
  ).length;
}

/**
 * Daily prices from before `startDate` up to today, oldest first.
 *
 * There is no made-up stand-in when the providers fail, and no flag to ask for
 * one. A backtest on invented prices gives a win rate computed from noise, and
 * someone may put money behind it.
 */
async function fetchPrices(symbol: string, startDate: Date): Promise<OHLCV[]> {
  const days = Math.ceil((Date.now() - startDate.getTime()) / DAY_MS) + WARM_UP_DAYS;
  try {
    const history = await marketDataService.getHistory(
      symbol,
      AssetType.STOCK,
      TimeInterval.ONE_DAY,
      days,
    );
    if (history.data.length === 0) throw new Error("no prices returned");
    return history.data
      .map(({ timestamp, open, high, low, close, volume }) => ({
        timestamp: new Date(timestamp).getTime(),
        open,
        high,
        low,
        close,
        volume,
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
  } catch (err) {
    console.error(`[trading/backtest] no prices for ${symbol}:`, err);
    throw new PricesUnavailableError(symbol, err);
  }
}

function summarizeResult(r: {
  totalReturn: number;
  sharpeRatio: number;
  maxDrawdown: number;
  winRate: number;
  totalTrades: number;
  strategyName: string;
  symbol: string;
}) {
  return {
    strategyName: r.strategyName,
    symbol: r.symbol,
    totalReturn: r.totalReturn,
    sharpeRatio: r.sharpeRatio,
    maxDrawdown: r.maxDrawdown,
    winRate: r.winRate,
    totalTrades: r.totalTrades,
  };
}
