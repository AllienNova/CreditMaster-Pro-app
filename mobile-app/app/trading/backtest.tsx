/**
 * Backtest Results: rows of this user's saved backtests.
 *
 * The route answers with a plain list of database rows. This screen looked
 * for `results` with camelCase names, so it said "No Backtest Results" to
 * everyone, a failed load included. Units differ by column and the names don't
 * say so: `total_return` is dollars, `max_drawdown` and `annualized_return`
 * are percentages, `win_rate` is a fraction.
 */

import React, { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { api } from "../../src/services/api/client";
import type { ApiResponse } from "../../src/services/api/types";
import {
  ActionButton,
  Card,
  EmptyState,
  ErrorState,
  Figure,
  LoadingState,
  Notice,
  ui,
} from "../../src/components/trading/TradingUi";
import { useTradingLoad } from "../../src/components/trading/useTradingLoad";
import {
  day,
  decimal,
  isNumber,
  money,
  percent,
  percentOfRatio,
  quantity,
} from "../../src/components/trading/tradingFormat";

/** The columns used from backtest_results. Numbers can be null. */
interface BacktestRow {
  id: string;
  strategy_name?: string | null;
  /** The symbol tested. Rows saved before 2026-12-28 list every one in the request. */
  symbols?: string[] | null;
  start_date?: string | null;
  end_date?: string | null;
  initial_capital?: number | null;
  total_return?: number | null;
  annualized_return?: number | null;
  sharpe_ratio?: number | null;
  max_drawdown?: number | null;
  win_rate?: number | null;
  profit_factor?: number | null;
  total_trades?: number | null;
  created_at?: string | null;
}

async function loadBacktests(): Promise<ApiResponse<BacktestRow[]>> {
  const res = await api.get<BacktestRow[]>("/trading/backtest");
  return res.success && !Array.isArray(res.data)
    ? { success: false, message: "Your backtests came back in a form this app can't read." }
    : res;
}

export default function BacktestScreen() {
  const results = useTradingLoad(loadBacktests);
  const rows = results.data ?? [];

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.content}
      refreshControl={
        <RefreshControl refreshing={results.refreshing} onRefresh={results.refresh} />
      }
    >
      <Text style={ui.body}>
        A backtest replays a strategy on past prices. Nothing here was traded with real money, and
        past results do not say how a strategy will do next.
      </Text>
      {results.status === "loading" ? <LoadingState label="Loading backtests" /> : null}
      {results.status === "error" ? (
        <ErrorState
          title="We couldn't load your backtests"
          message={results.message ?? ""}
          onRetry={results.reload}
        />
      ) : null}
      {results.status === "ready" && results.message ? (
        <Notice alert onRetry={results.reload}>
          {"We couldn't reload your backtests. This list may be out of date."}
        </Notice>
      ) : null}
      {results.status === "ready" && rows.length === 0 ? (
        <EmptyState
          title="No backtests yet"
          message="Backtests you run on the Fynvita website appear here."
          actionLabel="Browse strategies"
          onAction={() => router.push("/trading/strategies")}
        />
      ) : null}
      {rows.map((row) => (
        <BacktestCard key={row.id} row={row} />
      ))}
    </ScrollView>
  );
}

/** With several symbols in one request, the saved row doesn't say which one it is for. */
function symbolOf(symbols: BacktestRow["symbols"]): string {
  if (!Array.isArray(symbols) || symbols.length === 0) return "Not available";
  return symbols.length === 1 ? symbols[0] : `One of ${symbols.join(", ")}`;
}

function BacktestCard({ row }: { row: BacktestRow }) {
  const [open, setOpen] = useState(false);
  const name = row.strategy_name || "Unnamed strategy";
  // For these the server averages the return over test windows and saves the
  // smallest window's drawdown, so neither can be shown as the run's own.
  const isWalkForward = name.endsWith("(Walk-Forward)");
  const returnPercent =
    isNumber(row.total_return) && isNumber(row.initial_capital) && row.initial_capital > 0
      ? (row.total_return / row.initial_capital) * 100
      : null;

  return (
    <Card title={name}>
      <Figure label="Symbol" value={symbolOf(row.symbols)} />
      <Figure label="Period" value={`${day(row.start_date)} to ${day(row.end_date)}`} />
      <Figure
        label={isWalkForward ? "Average simulated return per window" : "Simulated return"}
        value={`${money(row.total_return, { signed: true })} (${percent(returnPercent, { signed: true })})`}
      />
      <Figure
        label="Largest simulated drop"
        value={
          isWalkForward
            ? "Not available for walk-forward runs"
            : percent(isNumber(row.max_drawdown) ? Math.abs(row.max_drawdown) : null)
        }
      />
      <Figure label="Simulated trades" value={quantity(row.total_trades)} />
      {open ? (
        <View>
          <Figure label="Trades closed with a gain" value={percentOfRatio(row.win_rate, { digits: 1 })} />
          <Figure label="Starting amount" value={money(row.initial_capital)} />
          <Figure
            label="Yearly rate of return"
            value={percent(row.annualized_return, { signed: true })}
          />
          <Figure label="Sharpe ratio" value={decimal(row.sharpe_ratio)} />
          <Figure label="Gains divided by losses" value={decimal(row.profit_factor)} />
          <Figure label="Run on" value={day(row.created_at)} />
        </View>
      ) : null}
      <ActionButton
        label={open ? "Show less" : "Show more"}
        accessibilityLabel={`${open ? "Show less" : "Show more"} about ${name}`}
        expanded={open}
        variant="plain"
        onPress={() => setOpen((value) => !value)}
      />
    </Card>
  );
}
