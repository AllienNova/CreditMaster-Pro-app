/** Sets a monthly limit for one category: POST /api/financial/budgets. */

import React, { useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
} from "react-native";
import { lightTheme as theme } from "../../constants/theme";
import { NOT_IN_ACCOUNT } from "../../services/api/messages";
import { useBudgetStore } from "../../store/budgetStore";
import { formatLabel, parseAmount } from "../../utils/money";
import { Card } from "../Card";

/** The categories the server accepts (src/lib/financial/types/budget.types.ts). */
const CATEGORIES = [
  "groceries",
  "dining_out",
  "housing",
  "utilities",
  "transportation",
  "insurance",
  "healthcare",
  "debt_payments",
  "entertainment",
  "shopping",
  "personal_care",
  "fitness",
  "subscriptions",
  "savings",
  "investments",
  "emergency_fund",
  "education",
  "travel",
  "gifts",
  "pets",
  "childcare",
  "other",
];

export function BudgetForm({
  onSaved,
}: {
  onSaved: () => void;
}): React.ReactElement {
  const { createBudget, isCreating } = useBudgetStore();
  const [category, setCategory] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const save = async () => {
    const limit = parseAmount(text);
    if (!category) return setNotice("Choose a category.");
    if (limit === null) return setNotice("Enter a limit above zero.");
    setNotice(null);
    if (await createBudget({ category, limit, period: "monthly" })) {
      setNotice(`${formatLabel(category)} budget saved.`);
      setCategory(null);
      setText("");
      onSaved();
    } else {
      setNotice(
        useBudgetStore.getState().error === NOT_IN_ACCOUNT
          ? "Your account does not include creating budgets."
          : "We could not save this budget. Try again.",
      );
    }
  };

  return (
    <Card style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">
        Add a budget
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="radiogroup"
      >
        {CATEGORIES.map((id) => {
          const checked = id === category;
          return (
            <TouchableOpacity
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => setCategory(id)}
              style={[styles.chip, checked && styles.chipOn]}
            >
              <Text style={[styles.chipText, checked && styles.chipTextOn]}>
                {formatLabel(id)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <TextInput
        accessibilityLabel="Monthly limit"
        keyboardType="decimal-pad"
        placeholder="Monthly limit"
        placeholderTextColor={theme.colors.textSecondary}
        style={styles.input}
        value={text}
        onChangeText={setText}
      />
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled: isCreating, busy: isCreating }}
        disabled={isCreating}
        onPress={save}
        style={[styles.button, isCreating && styles.buttonBusy]}
      >
        <Text style={styles.buttonText}>
          {isCreating ? "Saving..." : "Save budget"}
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

const styles = StyleSheet.create({
  card: { marginBottom: theme.spacing.lg },
  heading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: theme.spacing.md,
    marginRight: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  chipOn: {
    backgroundColor: theme.colors.primaryDark,
    borderColor: theme.colors.primaryDark,
  },
  chipText: { fontSize: 14, color: theme.colors.text },
  chipTextOn: { color: "#FFFFFF", fontWeight: theme.fontWeight.semibold },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    marginVertical: theme.spacing.md,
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
  notice: { color: theme.colors.text, marginTop: theme.spacing.sm },
});
