/**
 * Financial Goals. Lists the goals the user saved (GET /financial/goals).
 *
 * The coach engine's own goal endpoint answered "created" for goals it never
 * stored, so goals are now created on /financial/create-goal.
 */

import React, { useEffect } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router, type Href } from "expo-router";
import { Button } from "../../src/components/Button";
import {
  EmptyNote,
  ErrorState,
  kit,
  LinkRow,
  LoadingState,
  Meter,
} from "../../src/components/ScreenKit";
import { useGoalStore } from "../../src/store/goalStore";
import type { FinancialGoal } from "../../src/services/api/types";
import {
  formatDay,
  formatDollars,
  goalPercent,
} from "../../src/utils/coachMath";

const STATUS: Record<FinancialGoal["status"], string> = {
  active: "Active",
  completed: "Completed",
  paused: "Paused",
};

function summary(goal: FinancialGoal): string {
  const day = formatDay(goal.targetDate ?? goal.deadline);
  return [
    `${formatDollars(goal.currentAmount)} of ${formatDollars(goal.targetAmount)}`,
    STATUS[goal.status],
    day ? `Target date ${day}` : "No target date",
  ].join(". ");
}

export default function GoalsScreen() {
  const { goals, isLoadingGoals, error, fetchGoals } = useGoalStore();

  useEffect(() => {
    void fetchGoals();
  }, [fetchGoals]);

  const createGoal = () => router.push("/financial/create-goal" as Href);

  return (
    <ScrollView
      style={kit.screen}
      contentContainerStyle={kit.content}
      refreshControl={
        <RefreshControl
          refreshing={isLoadingGoals && goals.length > 0}
          onRefresh={() => void fetchGoals()}
        />
      }
    >
      {error ? (
        <ErrorState
          message={
            goals.length > 0
              ? "Your goals could not be updated. These are the last ones loaded."
              : "Your goals could not be loaded."
          }
          onRetry={() => void fetchGoals()}
        />
      ) : null}

      {goals.length > 0 ? (
        <>
          {goals.map((goal) => (
            <View key={goal.id} style={{ gap: 4 }}>
              <LinkRow
                title={goal.name}
                subtitle={summary(goal)}
                onPress={() =>
                  router.push(
                    `/coach/goal-detail?id=${encodeURIComponent(goal.id)}` as Href,
                  )
                }
              />
              <Meter
                percent={goalPercent(goal.currentAmount, goal.targetAmount)}
                label={`${goal.name} progress`}
              />
              <Text style={kit.muted}>
                {goalPercent(goal.currentAmount, goal.targetAmount)}% saved
              </Text>
            </View>
          ))}
          <Button title="Create a goal" onPress={createGoal} />
        </>
      ) : isLoadingGoals ? (
        <LoadingState label="Loading your goals" />
      ) : error ? null : (
        <EmptyNote
          title="No goals yet"
          message="Pick something to save for and set an amount and a date."
          actionTitle="Create a goal"
          onAction={createGoal}
        />
      )}
    </ScrollView>
  );
}
