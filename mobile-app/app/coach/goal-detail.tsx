/**
 * One goal: what is saved, what is left, and which quarter marks the saved
 * amount has passed. Nothing here is a forecast; the pace calculator works
 * only on the monthly amount typed into it.
 */

import React, { useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "../../src/components/Button";
import { Input } from "../../src/components/Input";
import {
  EmptyNote,
  ErrorState,
  Heading,
  kit,
  LoadingState,
  Meter,
} from "../../src/components/ScreenKit";
import { lightTheme } from "../../src/constants/theme";
import { useGoalStore } from "../../src/store/goalStore";
import type { FinancialGoal } from "../../src/services/api/types";
import {
  formatDay,
  formatDollars,
  formatMonths,
  goalPercent,
  MILESTONES,
  monthFromNow,
  monthsToReach,
  parseDollars,
} from "../../src/utils/coachMath";

const AMOUNT_ERROR = "Enter an amount above $0, such as 50 or 50.25.";

function Milestones({ goal }: { goal: FinancialGoal }) {
  const percent = goalPercent(goal.currentAmount, goal.targetAmount);
  return (
    <View style={kit.card}>
      <Heading>Milestones</Heading>
      {MILESTONES.map((mark) => {
        const reached = percent >= mark;
        return (
          <View key={mark} style={kit.row} accessible>
            <Text style={kit.body}>
              {`${mark}% (${formatDollars((goal.targetAmount * mark) / 100)})`}
            </Text>
            <View style={[kit.row, { gap: 4 }]}>
              <Ionicons
                name={reached ? "checkmark-circle" : "ellipse-outline"}
                size={18}
                color={
                  reached
                    ? lightTheme.colors.primaryDark
                    : lightTheme.colors.textSecondary
                }
              />
              <Text style={kit.muted}>{reached ? "Reached" : "Not yet"}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function RecordSaving({ goal }: { goal: FinancialGoal }) {
  const { contributeToGoal, isContributing } = useGoalStore();
  const [amount, setAmount] = useState("");
  const [problem, setProblem] = useState<string | undefined>();
  const [saved, setSaved] = useState<string | null>(null);

  const submit = async () => {
    setSaved(null);
    const value = parseDollars(amount);
    if (value === null) {
      setProblem(AMOUNT_ERROR);
      return;
    }
    setProblem(undefined);
    if (await contributeToGoal(goal.id, value)) {
      setAmount("");
      setSaved(`${formatDollars(value)} recorded.`);
    } else {
      // The store's `error` also drives the page-level message, so clear it.
      useGoalStore.getState().clearError();
      setProblem("That was not recorded. Check your connection and try again.");
    }
  };

  return (
    <View style={kit.card}>
      <Heading>Record money you saved</Heading>
      <Text style={kit.muted}>
        This updates your goal. It does not move any money.
      </Text>
      <Input
        label="Amount"
        accessibilityLabel="Amount saved, in dollars"
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
        error={problem}
      />
      {saved ? (
        <Text style={kit.body} accessibilityLiveRegion="polite">
          {saved}
        </Text>
      ) : null}
      <Button title="Record" onPress={submit} loading={isContributing} />
    </View>
  );
}

function PaceCalculator({ remaining }: { remaining: number }) {
  const [monthly, setMonthly] = useState("");
  const amount = parseDollars(monthly);
  const months = amount === null ? null : monthsToReach(remaining, amount);
  return (
    <View style={kit.card}>
      <Heading>How long would it take?</Heading>
      <Input
        label="Amount you would save each month"
        accessibilityLabel="Amount you would save each month, in dollars"
        keyboardType="decimal-pad"
        value={monthly}
        onChangeText={setMonthly}
        error={monthly && amount === null ? AMOUNT_ERROR : undefined}
      />
      {months !== null ? (
        <Text style={kit.body} accessibilityLiveRegion="polite">
          {`${formatMonths(months)}, around ${monthFromNow(months)}`}
        </Text>
      ) : null}
      <Text style={kit.muted}>
        Based on the amount you enter, with no interest or growth counted.
      </Text>
    </View>
  );
}

export default function GoalDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { goals, isLoadingGoals, error, fetchGoals } = useGoalStore();
  const [hasLoaded, setHasLoaded] = useState(false);
  const goal = goals.find((candidate) => candidate.id === id);

  useEffect(() => {
    let active = true;
    void fetchGoals().finally(() => {
      if (active) setHasLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [fetchGoals]);

  if (!goal) {
    return (
      <View style={[kit.screen, kit.content]}>
        {!hasLoaded || isLoadingGoals ? (
          <LoadingState label="Loading your goal" />
        ) : error ? (
          <ErrorState
            message="Your goal could not be loaded."
            onRetry={() => void fetchGoals()}
          />
        ) : (
          <EmptyNote
            title={id ? "Goal not found" : "No goal chosen"}
            message="Open one from your list of goals."
            actionTitle="See your goals"
            onAction={() => router.replace("/coach/goals" as Href)}
          />
        )}
      </View>
    );
  }

  const percent = goalPercent(goal.currentAmount, goal.targetAmount);
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
  const day = formatDay(goal.targetDate ?? goal.deadline);

  return (
    <ScrollView
      style={kit.screen}
      contentContainerStyle={kit.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={isLoadingGoals && hasLoaded}
          onRefresh={() => void fetchGoals()}
        />
      }
    >
      {error ? (
        <ErrorState
          message="This goal could not be updated. These are the last figures loaded."
          onRetry={() => void fetchGoals()}
        />
      ) : null}
      <View style={kit.card}>
        <Heading>{goal.name}</Heading>
        <Text style={kit.figure}>{formatDollars(goal.currentAmount)}</Text>
        <Text style={kit.muted}>
          {`saved of ${formatDollars(goal.targetAmount)}`}
        </Text>
        <Meter percent={percent} label={`${goal.name} progress`} />
        <Text style={kit.body}>{`${percent}% saved`}</Text>
        <Text style={kit.muted}>
          {remaining > 0 ? `${formatDollars(remaining)} to go` : "Target reached"}
        </Text>
        <Text style={kit.muted}>
          {day ? `Target date ${day}` : "No target date"}
        </Text>
      </View>
      <Milestones goal={goal} />
      {goal.status !== "completed" ? <RecordSaving goal={goal} /> : null}
      {remaining > 0 ? <PaceCalculator remaining={remaining} /> : null}
    </ScrollView>
  );
}
