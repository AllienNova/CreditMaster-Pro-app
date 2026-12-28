/**
 * One strategy: what it is for and the rules it follows.
 *
 * "Paper Trade" and "Live Trade" used to end in an alert saying a session had
 * started or live trading was on. Nothing was sent to anyone, and the app has
 * no way to attach a strategy to an account, so both are gone. A link to paper
 * trading is what there really is.
 */

import React, { useCallback } from "react";
import { RefreshControl, ScrollView, Text } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  ActionButton,
  Card,
  ErrorState,
  Figure,
  LoadingState,
  Notice,
  ui,
} from "../../../src/components/trading/TradingUi";
import { useTradingLoad } from "../../../src/components/trading/useTradingLoad";
import { plainWords } from "../../../src/components/trading/tradingFormat";
import {
  exitDistanceOf,
  listOf,
  loadStrategy,
  riskLabel,
  riskLevelOf,
  rulesOf,
  textOf,
} from "../../../src/components/trading/strategyLibrary";

export default function StrategyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => loadStrategy(id), [id]);
  const strategy = useTradingLoad(load);

  if (strategy.status === "loading") return <LoadingState label="Loading strategy" />;
  if (strategy.status === "error" || !strategy.data) {
    return (
      <ErrorState
        title="We couldn't open this strategy"
        message={strategy.message ?? ""}
        onRetry={strategy.reload}
      />
    );
  }
  const row = strategy.data;
  const indicators = listOf(row, "indicators");
  const suits = listOf(row, "idealConditions");

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.content}
      refreshControl={
        <RefreshControl refreshing={strategy.refreshing} onRefresh={strategy.refresh} />
      }
    >
      {strategy.message ? (
        <Notice alert onRetry={strategy.reload}>
          {"We couldn't reload this strategy. It may be out of date."}
        </Notice>
      ) : null}
      <Text accessibilityRole="header" style={ui.title}>
        {row.name}
      </Text>
      {row.description ? <Text style={ui.body}>{row.description}</Text> : null}

      <Card title="About">
        <Figure label="Risk" value={riskLabel(riskLevelOf(row))} />
        <Figure label="Kind" value={plainWords(row.category ?? "") || "Not available"} />
        <Figure label="Time frame" value={textOf(row, "timeframe") ?? "Not available"} />
        {indicators.length ? <Figure label="Indicators" value={indicators.join(", ")} /> : null}
        {suits.length ? (
          <Figure label="Written for" value={suits.map(plainWords).join(", ")} />
        ) : null}
        <Figure label="Added by" value={row.is_system ? "Fynvita" : "A member"} />
      </Card>

      <Rules title="Enters a trade when all of these are true" rules={rulesOf(row, "entryRules")} />
      <Rules title="Leaves a trade when all of these are true" rules={rulesOf(row, "exitRules")} />

      <Card title="Distance from the entry price">
        <Figure label="Stop loss" value={exitDistanceOf(row, "stopLoss")} />
        <Figure label="Take profit" value={exitDistanceOf(row, "takeProfit")} />
        <Figure label="Trailing stop" value={exitDistanceOf(row, "trailingStop")} />
      </Card>

      <Text style={ui.body}>
        This is for learning, not advice. Following these rules can lose money. This app does not
        run strategies for you.
      </Text>
      <ActionButton
        label="Practice with paper trading"
        onPress={() => router.push("/trading/paper")}
      />
    </ScrollView>
  );
}

function Rules({ title, rules }: { title: string; rules: string[] }) {
  return (
    <Card title={title}>
      {rules.length === 0 ? <Text style={ui.body}>No rules were saved.</Text> : null}
      {rules.map((rule, index) => (
        <Text key={index} style={ui.body}>
          {`${index + 1}. ${rule}`}
        </Text>
      ))}
    </Card>
  );
}
