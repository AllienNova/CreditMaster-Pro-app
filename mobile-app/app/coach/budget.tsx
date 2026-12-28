/**
 * Budget Optimizer: what each budget has left, and which ones no longer match
 * the spending.
 *
 * The income-share "optimizations", their savings total, difficulty and canned
 * analysis are gone: none of them came from this user's data.
 */

import React, { useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router, type Href } from "expo-router";
import { BudgetSuggestions } from "../../src/components/ai/BudgetSuggestions";
import {
  EmptyNote,
  ErrorState,
  Heading,
  kit,
  LinkRow,
  LoadingState,
  Meter,
} from "../../src/components/ScreenKit";
import { useBudgetStore } from "../../src/store/budgetStore";
import type { Budget } from "../../src/services/api/types";
import { formatCategory, formatDollars } from "../../src/utils/coachMath";

function BudgetRow({ budget }: { budget: Budget }) {
  const name = formatCategory(budget.category);
  const left = budget.limit - budget.spent;
  const percent = budget.limit > 0 ? (budget.spent / budget.limit) * 100 : 0;
  return (
    <View>
      <View style={kit.row}>
        <Text style={kit.strong}>{name}</Text>
        <Text style={kit.muted}>{formatCategory(budget.period)}</Text>
      </View>
      <Text style={kit.body}>
        {`${formatDollars(budget.spent)} spent of ${formatDollars(budget.limit)}`}
      </Text>
      <Meter percent={percent} label={`${name} budget used`} />
      <Text style={kit.muted}>
        {left >= 0
          ? `${formatDollars(left)} left`
          : `Over budget by ${formatDollars(-left)}`}
      </Text>
    </View>
  );
}

export default function BudgetOptimizerScreen() {
  const { budgets, isLoadingBudgets, error, fetchBudgets } = useBudgetStore();
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    void fetchBudgets();
  }, [fetchBudgets, refreshKey]);

  const createBudget = () => router.push("/financial/budgets" as Href);

  return (
    <ScrollView
      style={kit.screen}
      contentContainerStyle={kit.content}
      refreshControl={
        <RefreshControl
          refreshing={isLoadingBudgets && budgets.length > 0}
          onRefresh={() => setRefreshKey((key) => key + 1)}
        />
      }
    >
      <View style={kit.card}>
        <Heading>Your budgets</Heading>
        {error ? (
          <ErrorState
            message="Your budgets could not be loaded."
            onRetry={() => void fetchBudgets()}
          />
        ) : isLoadingBudgets && budgets.length === 0 ? (
          <LoadingState label="Loading your budgets" />
        ) : budgets.length === 0 ? (
          <EmptyNote
            title="No budgets yet"
            message="Set a limit for a category to see what is left of it."
            actionTitle="Create a budget"
            onAction={createBudget}
          />
        ) : (
          budgets.map((budget) => <BudgetRow key={budget.id} budget={budget} />)
        )}
      </View>
      <BudgetSuggestions refreshKey={refreshKey} />
      {budgets.length > 0 ? (
        <LinkRow
          icon="wallet-outline"
          title="Edit your budgets"
          onPress={createBudget}
        />
      ) : null}
    </ScrollView>
  );
}
