/**
 * Autonomous Trade Executor
 *
 * Executes trades discovered by the signal scanner, after validating
 * through the operating mode manager and risk gateway. Only runs when
 * the user is in AUTONOMOUS mode with all risk gates passing.
 */

import {
  PCTTTradingService,
  type TradeSetup,
  type ExecutionResult,
} from "@/lib/trading/pctt/pctt-trading-service";
import { createOperatingModeManager } from "@/lib/trading/modes/operating-mode-manager";
import { supabaseAdmin } from "@/lib/supabase/server";
import type {
  ScanResult,
  AutonomousTradeResult,
  PortfolioHealthResult,
  HealthAlert,
} from "./autonomous-types";

// ============================================================================
// TRADE EXECUTION
// ============================================================================

/**
 * Execute a trade from a scan result. Validates mode, risk, and executes
 * through the PCTT trading service which handles the 3-gate risk architecture.
 */
export async function executeAutonomousTrade(
  userId: string,
  scanResult: ScanResult,
  service: PCTTTradingService,
): Promise<AutonomousTradeResult> {
  const startTime = Date.now();

  // 1. Verify user is in AUTONOMOUS mode
  const modeManager = createOperatingModeManager(userId);
  const modeStatus = await modeManager.getModeStatus();

  if (!modeStatus.success || !modeStatus.data) {
    return {
      success: false,
      symbol: scanResult.symbol,
      side: scanResult.side ?? "buy",
      error: "Failed to retrieve operating mode status",
      executedAt: Date.now(),
      latencyMs: Date.now() - startTime,
    };
  }

  // R-TRD-01: the kill switch's halt stops every execution, whatever the mode.
  if (modeStatus.data.tradingHalted) {
    return {
      success: false,
      symbol: scanResult.symbol,
      side: scanResult.side ?? "buy",
      error: "Cannot auto-execute: trading is halted",
      executedAt: Date.now(),
      latencyMs: Date.now() - startTime,
    };
  }

  const currentMode = modeStatus.data.currentMode;
  if (currentMode !== "autonomous") {
    return {
      success: false,
      symbol: scanResult.symbol,
      side: scanResult.side ?? "buy",
      error: `Cannot auto-execute: user is in ${currentMode} mode (requires autonomous)`,
      executedAt: Date.now(),
      latencyMs: Date.now() - startTime,
    };
  }

  // 2. Build trade setup from scan result
  // The PCTT trading service handles risk gateway validation internally
  try {
    const candles = await import("./signal-scanner").then((m) =>
      m.fetchCandles(scanResult.symbol),
    );
    const setup: TradeSetup | null = await service.analyzeForTrade(
      scanResult.symbol,
      candles,
    );

    if (!setup || !setup.isValid) {
      return {
        success: false,
        symbol: scanResult.symbol,
        side: scanResult.side ?? "buy",
        error: `Trade setup invalid: ${setup?.validationErrors.join(", ") ?? "no signal"}`,
        executedAt: Date.now(),
        latencyMs: Date.now() - startTime,
      };
    }

    // 3. Execute through PCTT service (includes 3-gate risk validation)
    const result: ExecutionResult = await service.executeTrade(setup);

    // 4. Log the autonomous execution
    await logAutonomousExecution(userId, scanResult, result);

    return {
      success: result.success,
      tradeId: result.tradeId,
      orderId: result.orderId,
      symbol: result.symbol ?? scanResult.symbol,
      side: (result.side as "buy" | "sell") ?? scanResult.side ?? "buy",
      quantity: result.quantity,
      entryPrice: result.entryPrice,
      stopLoss: result.stopLoss,
      takeProfit: result.takeProfit,
      error: result.error,
      executedAt: Date.now(),
      latencyMs: Date.now() - startTime,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      symbol: scanResult.symbol,
      side: scanResult.side ?? "buy",
      error: `Execution error: ${errorMsg}`,
      executedAt: Date.now(),
      latencyMs: Date.now() - startTime,
    };
  }
}

// ============================================================================
// PORTFOLIO HEALTH CHECK
// ============================================================================

/**
 * Run a portfolio health check. Monitors loss velocity, drawdown,
 * concentration risk, and triggers kill switch if thresholds exceeded.
 */
export async function checkPortfolioHealth(
  userId: string,
  service: PCTTTradingService,
): Promise<PortfolioHealthResult> {
  const alerts: HealthAlert[] = [];
  let killSwitchTriggered = false;

  try {
    const stats = await service.getTradingStats();

    const dailyPLPercent =
      stats.totalExposure > 0 ? stats.dailyPL / stats.totalExposure : 0;

    // Check daily loss limit (3% threshold)
    if (dailyPLPercent < -0.03) {
      alerts.push({
        severity: "critical",
        type: "drawdown",
        message: `Daily loss ${(dailyPLPercent * 100).toFixed(1)}% exceeds -3% threshold`,
        value: dailyPLPercent,
        threshold: -0.03,
      });
    }

    // Check exposure limit
    if (stats.openPositionCount > 10) {
      alerts.push({
        severity: "warning",
        type: "exposure_limit",
        message: `${stats.openPositionCount} open positions exceeds recommended limit of 10`,
        value: stats.openPositionCount,
        threshold: 10,
      });
    }

    // Calculate loss velocity (losses per hour in the current session)
    const lossVelocity = await calculateLossVelocity(userId);

    if (lossVelocity > 0.03) {
      // A non-finite velocity means the guard could not be evaluated at all —
      // calculateLossVelocity returns Infinity when the account has no usable
      // equity. Say that, rather than reporting "Infinity%/hr" as if it were a
      // measurement, because the operator's response differs: one is a losing
      // session, the other is a broken risk record.
      const message = Number.isFinite(lossVelocity)
        ? `Loss velocity ${(lossVelocity * 100).toFixed(1)}%/hr exceeds 3%/hr threshold`
        : "Loss velocity could not be evaluated: no usable account equity in user_risk_settings. Failing closed.";

      alerts.push({
        severity: "critical",
        type: "loss_velocity",
        message,
        value: lossVelocity,
        threshold: 0.03,
      });

      // Trigger kill switch for critical loss velocity. A halt that did not
      // land is reported as its own critical alert, never as triggered.
      const outcome = await triggerAutonomousKillSwitch(userId, "loss_velocity", lossVelocity);
      killSwitchTriggered = outcome.halted;
      if (!outcome.halted) {
        alerts.push({
          severity: "critical",
          type: "kill_switch_failed",
          message: `Kill switch could not halt trading: ${outcome.error}`,
          value: lossVelocity,
          threshold: 0.03,
        });
      }
    }

    // Check if cannot trade due to existing limits
    if (!stats.canTrade) {
      alerts.push({
        severity: "warning",
        type: "exposure_limit",
        message: stats.reason ?? "Trading restricted by risk limits",
        value: 0,
        threshold: 0,
      });
    }

    const healthy = alerts.filter((a) => a.severity === "critical").length === 0;

    return {
      userId,
      checkedAt: Date.now(),
      healthy,
      dailyPL: stats.dailyPL,
      dailyPLPercent,
      lossVelocity,
      openPositions: stats.openPositionCount,
      totalExposure: stats.totalExposure,
      killSwitchTriggered,
      alerts,
    };
  } catch (err) {
    return {
      userId,
      checkedAt: Date.now(),
      healthy: false,
      dailyPL: 0,
      dailyPLPercent: 0,
      lossVelocity: 0,
      openPositions: 0,
      totalExposure: 0,
      killSwitchTriggered: false,
      alerts: [
        {
          severity: "critical",
          type: "exposure_limit",
          message: `Health check error: ${err instanceof Error ? err.message : String(err)}`,
          value: 0,
          threshold: 0,
        },
      ],
    };
  }
}

// ============================================================================
// GRADUATION CHECK
// ============================================================================

/**
 * Check if the user meets graduation criteria for their current mode
 * and trigger a mode transition if they do.
 */
export async function checkGraduation(userId: string): Promise<{
  graduated: boolean;
  fromMode: string;
  toMode?: string;
  reason: string;
}> {
  const modeManager = createOperatingModeManager(userId);
  const progressResult = await modeManager.getGraduationProgress();

  if (!progressResult.success || !progressResult.data) {
    return {
      graduated: false,
      fromMode: "UNKNOWN",
      reason: `Failed to check graduation: ${progressResult.error ?? "unknown error"}`,
    };
  }

  const progress = progressResult.data;

  if (!progress.allCriteriaMet) {
    const unmet = Object.entries(progress.criteria)
      .filter(([, p]) => !p.met)
      .map(([key]) => key)
      .join(", ");
    return {
      graduated: false,
      fromMode: progress.currentMode,
      reason: `Not ready: unmet criteria — ${unmet}`,
    };
  }

  // Attempt graduation
  const graduateResult = await modeManager.graduate();

  if (!graduateResult.success) {
    return {
      graduated: false,
      fromMode: progress.currentMode,
      reason: `Graduation failed: ${graduateResult.error ?? "unknown error"}`,
    };
  }

  return {
    graduated: true,
    fromMode: progress.currentMode,
    toMode: graduateResult.data?.toMode,
    reason: `Graduated from ${progress.currentMode} to ${graduateResult.data?.toMode}`,
  };
}

// ============================================================================
// HELPERS
// ============================================================================

async function calculateLossVelocity(userId: string): Promise<number> {
  try {
    const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: lossError } = await (supabaseAdmin as any)
      .from("trade_history")
      .select("realized_pnl")
      .eq("user_id", userId)
      .gte("closed_at", oneHourAgo)
      .lt("realized_pnl", 0);

    // An unreadable loss history is not an empty one.
    if (lossError) throw new Error(`trade_history read failed: ${lossError.message ?? String(lossError)}`);
    if (!data || data.length === 0) return 0;

    const totalLoss = data.reduce(
      (sum: number, row: { realized_pnl: number }) => sum + Math.abs(row.realized_pnl),
      0,
    );

    // Account equity is the denominator for the loss-velocity circuit breaker.
    //
    // This read `trading_accounts.account_size`, a column that does not exist
    // on that table and never has. The select therefore returned no usable row
    // and `?? 100_000` took over, so loss velocity was ALWAYS measured against
    // a hardcoded $100k account. On a $10k account a 5%-of-equity loss
    // registered as 0.5% and the breaker never tripped — the guard was
    // reporting on an account nobody owns.
    //
    // `user_risk_settings.equity` is the real figure: that table is the risk
    // surface (equity, peak_equity, kill_switch) and is what the rest of the
    // risk layer reads.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: risk, error: riskError } = await (supabaseAdmin as any)
      .from("user_risk_settings")
      .select("equity")
      .eq("user_id", userId)
      .single();

    const accountEquity = Number(risk?.equity);
    if (riskError || !Number.isFinite(accountEquity) || accountEquity <= 0) {
      // Refuse to invent a denominator. Returning 0 would read as "no losses"
      // and quietly disarm the breaker; a non-finite ratio makes the caller's
      // threshold comparison fail closed instead.
      console.error("calculateLossVelocity: no usable equity for user", {
        userId,
        error: riskError?.message,
      });
      return Number.POSITIVE_INFINITY;
    }

    return totalLoss / accountEquity;
  } catch (err) {
    // Unknown velocity trips the breaker; 0 would read as "no losses" (R-TRD-01).
    console.error("calculateLossVelocity failed; failing closed", { userId, error: err instanceof Error ? err.message : String(err) });
    return Number.POSITIVE_INFINITY;
  }
}

interface KillSwitchOutcome {
  halted: boolean;
  error?: string;
}

/**
 * Halt first, record second: stopping trading matters more than the record.
 * halt_trading sets trading_halted, operating_mode='watch' and clears
 * autonomous_enabled in one statement (R-TRD-01). Every failure is returned
 * and logged as an alert, never swallowed.
 */
async function triggerAutonomousKillSwitch(
  userId: string,
  reason: string,
  value: number,
): Promise<KillSwitchOutcome> {
  let haltError: string | undefined;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabaseAdmin as any).rpc("halt_trading", { p_user_id: userId, p_reason: reason });
    if (error) haltError = error.message ?? String(error);
  } catch (err) {
    haltError = err instanceof Error ? err.message : String(err);
  }
  if (haltError) {
    console.error("[ALERT] halt_write_failed", { alert: "halt_write_failed", userId, reason, error: haltError });
    return { halted: false, error: haltError };
  }
  console.error("[ALERT] kill_switch_fired", { alert: "kill_switch_fired", userId, reason, value });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  // idor-audit: pk-owner-checked — INSERT writes `user_id` from the caller-supplied id; there is no prior row to filter on
  const { error: eventError } = await (supabaseAdmin as any).from("circuit_breaker_events").insert({
    user_id: userId,
    breaker_type: "autonomous_kill_switch",
    severity: "critical",
    trigger_value: value,
    threshold_value: 0.03,
    action_taken: "halt_trading",
    details: { reason, source: "autonomous-executor" },
    resolved: false,
    operating_mode: "autonomous",
  });
  if (eventError) {
    console.error("[ALERT] kill_switch_event_write_failed", { alert: "kill_switch_event_write_failed", userId, error: eventError.message });
  }
  return { halted: true };
}

// autonomous_execution_logs does not exist in the Next.js app's Supabase
// project as of Wave 7 (docs/qa/triage-trading.md): this whole autonomous/
// directory only runs on the separate Fly.io autonomous-trading service, so
// whether the table is needed at all depends on infrastructure state this
// repo can't answer. The try/catch below used to be dead code for that
// specific failure: postgrest-js resolves `{ error }` rather than throwing,
// so a missing-table response was never an exception and the catch never
// ran. Now the resolved `error` is actually checked, so this audit-log
// write finally logs its own failure instead of silently doing nothing.
async function logAutonomousExecution(
  userId: string,
  scanResult: ScanResult,
  executionResult: ExecutionResult,
): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabaseAdmin as any)
      .from("autonomous_execution_logs")
      .insert({
        user_id: userId,
        symbol: scanResult.symbol,
        side: scanResult.side,
        q_score: scanResult.qScore,
        entry_price: executionResult.entryPrice,
        stop_loss: executionResult.stopLoss,
        take_profit: executionResult.takeProfit,
        order_id: executionResult.orderId,
        success: executionResult.success,
        error: executionResult.error,
        operating_mode: executionResult.operatingMode,
      });

    if (error) {
      console.error(
        `[autonomous] Failed to log execution for ${scanResult.symbol}: ${error.message}`,
      );
    }
  } catch (err) {
    // Non-blocking — genuine network/exception failures land here
    console.error(
      `[autonomous] Failed to log execution for ${scanResult.symbol}`,
      err,
    );
  }
}
