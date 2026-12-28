/** The next payday from the user's income sources, or a way to get one. */

import React from "react";
import { StyleSheet, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import { lightTheme as theme } from "../../constants/theme";
import type { PaydayEstimate } from "../../services/api/financial";
import { formatDay, formatMoney } from "../../utils/money";
import { EmptyNotice } from "./EmptyNotice";

interface PaydayCountdownProps {
  /** null: no upcoming payday is known. */
  payday: PaydayEstimate | null;
  failed: boolean;
  onRetry: () => void;
}

function whenLabel(days: number): string {
  if (days <= 0) return "Expected today";
  return days === 1 ? "Expected in 1 day" : `Expected in ${days} days`;
}

export function PaydayCountdown({
  payday,
  failed,
  onRetry,
}: PaydayCountdownProps): React.ReactElement {
  if (failed) {
    return (
      <EmptyNotice
        message="We could not load your next payday."
        actionLabel="Try again"
        onAction={onRetry}
      />
    );
  }
  if (!payday) {
    return (
      <EmptyNotice
        message="No payday found yet. We estimate it from deposits in your linked accounts."
        actionLabel="Link an account"
        onAction={() => router.push("/financial/accounts")}
      />
    );
  }
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityHint="Opens your income"
      onPress={() => router.push("/financial/income")}
      style={styles.card}
    >
      <Text style={styles.when}>{whenLabel(payday.daysUntilPayday)}</Text>
      <Text style={styles.amount}>
        About {formatMoney(payday.expectedAmount, 0)} from {payday.sourceName}
      </Text>
      <Text style={styles.day}>{formatDay(payday.nextPayDate)}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  when: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
  amount: { fontSize: 14, color: theme.colors.text, marginTop: 4 },
  day: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
});
