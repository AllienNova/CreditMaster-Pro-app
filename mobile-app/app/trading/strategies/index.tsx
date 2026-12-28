/** Strategies: the library of rule sets, with a search and a risk filter. */

import React, { useState } from "react";
import { FlatList, RefreshControl, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ScreenHeader } from "../../../src/components/ScreenHeader";
import { lightTheme as theme } from "../../../src/constants/theme";
import {
  ActionButton,
  Badge,
  ChoiceChip,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  ui,
} from "../../../src/components/trading/TradingUi";
import { useTradingLoad } from "../../../src/components/trading/useTradingLoad";
import { plainWords } from "../../../src/components/trading/tradingFormat";
import {
  RISK_LEVELS,
  loadStrategies,
  riskLabel,
  riskLevelOf,
  textOf,
  type StrategyRow,
} from "../../../src/components/trading/strategyLibrary";

const RISK_FILTERS = ["all", ...RISK_LEVELS] as const;

export default function StrategiesListScreen() {
  const strategies = useTradingLoad(loadStrategies);
  const [search, setSearch] = useState("");
  const [risk, setRisk] = useState<(typeof RISK_FILTERS)[number]>("all");

  const all = strategies.data ?? [];
  const wanted = search.trim().toLowerCase();
  const found = all.filter(
    (row) =>
      (risk === "all" || riskLevelOf(row) === risk) &&
      `${row.name} ${row.description ?? ""}`.toLowerCase().includes(wanted),
  );

  return (
    <SafeAreaView style={ui.screen} edges={["bottom"]}>
      <ScreenHeader title="Strategies" />
      {strategies.status === "loading" ? <LoadingState label="Loading strategies" /> : null}
      {strategies.status === "error" ? (
        <ErrorState
          title="We couldn't load the strategies"
          message={strategies.message ?? ""}
          onRetry={strategies.reload}
        />
      ) : null}
      {strategies.status === "ready" ? (
        <FlatList
          data={found}
          keyExtractor={(row) => row.id}
          contentContainerStyle={ui.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={strategies.refreshing} onRefresh={strategies.refresh} />
          }
          renderItem={({ item }) => <StrategyCard row={item} />}
          ListHeaderComponent={
            <View style={{ gap: theme.spacing.md }}>
              {strategies.message ? (
                <Notice alert onRetry={strategies.reload}>
                  {"We couldn't reload the strategies. This list may be out of date."}
                </Notice>
              ) : null}
              <Text style={ui.body}>
                A strategy is a set of rules for entering and leaving a trade. Following one can
                lose money.
              </Text>
              <TextInput
                style={ui.input}
                value={search}
                onChangeText={setSearch}
                placeholder="Search strategies"
                placeholderTextColor={theme.colors.gray500}
                accessibilityLabel="Search strategies"
                autoCorrect={false}
              />
              <View style={ui.row}>
                {RISK_FILTERS.map((option) => (
                  <ChoiceChip
                    key={option}
                    label={option === "all" ? "All" : riskLabel(option)}
                    accessibilityLabel={`Show ${option === "all" ? "every risk level" : riskLabel(option).toLowerCase()}`}
                    selected={risk === option}
                    onPress={() => setRisk(option)}
                  />
                ))}
              </View>
            </View>
          }
          ListEmptyComponent={
            all.length === 0 ? (
              <EmptyState
                title="No strategies yet"
                message="There are no strategies in the library. You can still practice with paper trading."
                actionLabel="Open paper trading"
                onAction={() => router.push("/trading/paper")}
              />
            ) : (
              <View>
                <EmptyState
                  title="No strategies match"
                  message="Try another word or risk level."
                />
                <ActionButton
                  label="Clear search and filter"
                  variant="plain"
                  onPress={() => {
                    setSearch("");
                    setRisk("all");
                  }}
                />
              </View>
            )
          }
        />
      ) : null}
    </SafeAreaView>
  );
}

function StrategyCard({ row }: { row: StrategyRow }) {
  const level = riskLabel(riskLevelOf(row));
  const about = [plainWords(row.category ?? ""), textOf(row, "timeframe")]
    .filter(Boolean)
    .join(", ");
  return (
    <TouchableOpacity
      style={ui.card}
      accessibilityRole="button"
      accessibilityLabel={[row.name, level, about, row.description].filter(Boolean).join(". ")}
      accessibilityHint="Opens the strategy's rules"
      onPress={() => router.push(`/trading/strategies/${encodeURIComponent(row.id)}`)}
    >
      <View style={ui.spread}>
        <Text style={[ui.subtitle, ui.grow]}>{row.name}</Text>
        <Badge label={level} />
      </View>
      {row.description ? (
        <Text style={ui.body} numberOfLines={3}>
          {row.description}
        </Text>
      ) : null}
      {about ? <Text style={ui.small}>{about}</Text> : null}
    </TouchableOpacity>
  );
}
