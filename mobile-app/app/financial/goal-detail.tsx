/**
 * One savings goal: progress, what the user's own figures work out to, and a
 * way to record what they saved. Recording moves no money.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card } from "../../src/components/Card";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { EmptyNotice } from "../../src/components/financial/EmptyNotice";
import { lightTheme as theme } from "../../src/constants/theme";
import type { FinancialGoal } from "../../src/services/api/types";
import { selectGoalById, useGoalStore } from "../../src/store/goalStore";
import { monthlyNeeded, monthsToSave } from "../../src/utils/goalMath";
import {
  formatDay,
  formatLabel,
  formatMoney,
  parseAmount,
} from "../../src/utils/money";

const TITLE = "Goal";

function Progress({ goal }: { goal: FinancialGoal }) {
  const { currentAmount, targetAmount, monthlyContribution, status } = goal;
  const percent =
    targetAmount > 0 ? Math.round((currentAmount / targetAmount) * 100) : 0;
  const remaining = Math.max(0, targetAmount - currentAmount);
  const date = goal.targetDate ?? goal.deadline;
  const months = monthsToSave(remaining, monthlyContribution);
  const needed = monthlyNeeded(remaining, date);
  const day = formatDay(date);

  return (
    <Card style={styles.card}>
      <Text style={styles.figure}>{formatMoney(currentAmount)}</Text>
      <Text style={styles.body}>
        of {formatMoney(targetAmount)}, {percent}% saved
      </Text>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityLabel="Saved so far"
        accessibilityValue={{ min: 0, max: 100, now: Math.min(percent, 100) }}
      >
        <View style={[styles.fill, { width: `${Math.min(percent, 100)}%` }]} />
      </View>
      <Text style={styles.body}>{formatMoney(remaining)} to go</Text>
      <Text style={styles.body}>
        {day ? `Target date: ${day}` : "No target date"}
      </Text>
      <Text style={styles.body}>Status: {formatLabel(status)}</Text>
      {months && monthlyContribution ? (
        <Text style={styles.note}>
          At {formatMoney(monthlyContribution)} a month, the rest takes about{" "}
          {months} {months === 1 ? "month" : "months"}.
        </Text>
      ) : null}
      {needed ? (
        <Text style={styles.note}>
          To finish by {day}, you would need to save about {formatMoney(needed)}{" "}
          a month.
        </Text>
      ) : null}
    </Card>
  );
}

function RecordSaving({ goalId }: { goalId: string }) {
  const { contributeToGoal, isContributing } = useGoalStore();
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const save = async () => {
    const amount = parseAmount(text);
    if (amount === null) return setNotice("Enter an amount above zero.");
    setNotice(null);
    if (await contributeToGoal(goalId, amount)) {
      setText("");
      setNotice(`Added ${formatMoney(amount)} to this goal.`);
    } else {
      setNotice("We could not save that. Try again.");
    }
  };

  return (
    <Card style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">
        Record what you saved
      </Text>
      <Text style={styles.note}>
        This updates your progress. It does not move any money.
      </Text>
      <TextInput
        accessibilityLabel="Amount you saved"
        keyboardType="decimal-pad"
        placeholder="Amount"
        placeholderTextColor={theme.colors.textSecondary}
        style={styles.input}
        value={text}
        onChangeText={setText}
      />
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled: isContributing, busy: isContributing }}
        disabled={isContributing}
        onPress={save}
        style={[styles.button, isContributing && styles.buttonBusy]}
      >
        <Text style={styles.buttonText}>
          {isContributing ? "Saving..." : "Save"}
        </Text>
      </TouchableOpacity>
      {notice ? (
        <Text style={styles.notice} accessibilityLiveRegion="polite">
          {notice}
        </Text>
      ) : null}
    </Card>
  );
}

export default function GoalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goal = useGoalStore(selectGoalById(id ?? ""));
  const { fetchGoals, error } = useGoalStore();
  const [checked, setChecked] = useState(false);

  const load = useCallback(async () => {
    setChecked(false);
    await fetchGoals();
    setChecked(true);
  }, [fetchGoals]);

  useEffect(() => {
    load();
  }, [load]);

  if (!goal && !checked) {
    return <ScreenLoading title={TITLE} message="Loading your goal..." />;
  }
  if (!goal && error) {
    return (
      <ScreenError
        title={TITLE}
        message="We could not load your goal."
        onRetry={load}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title={goal?.name ?? TITLE} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {goal ? (
          <>
            <Progress goal={goal} />
            <RecordSaving goalId={goal.id} />
          </>
        ) : (
          <EmptyNotice
            title="Goal not found"
            message="It may have been deleted."
            actionLabel="See all goals"
            onAction={() => router.replace("/financial/goals")}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingTop: 0 },
  card: { marginBottom: theme.spacing.md },
  figure: {
    fontSize: 32,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  heading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  body: { fontSize: 14, lineHeight: 21, color: theme.colors.text },
  note: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.sm,
  },
  notice: { color: theme.colors.text, marginTop: theme.spacing.sm },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing.md,
    overflow: "hidden",
  },
  fill: { height: "100%", backgroundColor: theme.colors.primary },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    marginVertical: theme.spacing.sm,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  button: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primaryDark,
  },
  buttonBusy: { opacity: 0.6 },
  buttonText: { color: "#FFFFFF", fontWeight: theme.fontWeight.semibold },
});
