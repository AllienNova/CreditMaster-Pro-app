/**
 * Recommendations: budget changes and goals that are behind, both worked out
 * from the user's own rows.
 *
 * This screen used to show the coach engine's list, whose confidence, savings
 * and rates were constants and which read a missing credit score as 0.
 */

import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router, type Href } from "expo-router";
import { BudgetSuggestions } from "../../src/components/ai/BudgetSuggestions";
import {
  ErrorState,
  Heading,
  kit,
  LinkRow,
  LoadingState,
} from "../../src/components/ScreenKit";
import {
  coachSuggestionsApi,
  type GoalProjection,
} from "../../src/services/api/coachSuggestions";
import { formatDollars } from "../../src/utils/coachMath";

/** What the projection says about one goal, or null when it is on track. */
function describeGoal(goal: GoalProjection): string | null {
  const need = goal.requiredContribution;
  if (!goal.currentContribution) {
    return need
      ? `Nothing is being contributed. ${formatDollars(need)} a month would reach it on time.`
      : "Nothing is being contributed.";
  }
  if (!goal.monthsBehind || goal.monthsBehind <= 0) return null;
  const late = `${goal.monthsBehind} ${goal.monthsBehind === 1 ? "month" : "months"} late at the current contribution.`;
  return need
    ? `${late} ${formatDollars(need)} a month would reach it on time.`
    : late;
}

function GoalSuggestions({ refreshKey }: { refreshKey: number }) {
  const [goals, setGoals] = useState<GoalProjection[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await coachSuggestionsApi.getGoalProjections();
    if (res.success && res.data) setGoals(res.data);
    else setFailed(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const behind = (goals ?? []).flatMap((goal) => {
    const note = describeGoal(goal);
    return note ? [{ goal, note }] : [];
  });

  return (
    <View style={kit.card}>
      <Heading>Goals to look at</Heading>
      {failed ? (
        <ErrorState
          message="Your goal projections could not be loaded."
          onRetry={load}
        />
      ) : !goals ? (
        <LoadingState label="Loading goal projections" />
      ) : goals.length === 0 ? (
        <Text style={kit.muted}>
          No goals in progress. Create one to see whether it is on track.
        </Text>
      ) : behind.length === 0 ? (
        <Text style={kit.muted}>No goal is behind its date.</Text>
      ) : (
        behind.map(({ goal, note }) => (
          <LinkRow
            key={goal.goalId}
            title={goal.goalName}
            subtitle={note}
            onPress={() =>
              router.push(
                `/coach/goal-detail?id=${encodeURIComponent(goal.goalId)}` as Href,
              )
            }
          />
        ))
      )}
    </View>
  );
}

export default function RecommendationsScreen() {
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <ScrollView
      style={kit.screen}
      contentContainerStyle={kit.content}
      refreshControl={
        <RefreshControl
          refreshing={false}
          onRefresh={() => setRefreshKey((key) => key + 1)}
        />
      }
    >
      <Text style={kit.muted}>
        Changes to consider, worked out from your own spending, budgets and
        goals.
      </Text>
      <BudgetSuggestions refreshKey={refreshKey} />
      <GoalSuggestions refreshKey={refreshKey} />
      <LinkRow
        icon="wallet-outline"
        title="Edit your budgets"
        onPress={() => router.push("/financial/budgets" as Href)}
      />
      <LinkRow
        icon="flag-outline"
        title="See all your goals"
        onPress={() => router.push("/coach/goals" as Href)}
      />
    </ScrollView>
  );
}
