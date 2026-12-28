/**
 * Money tools: the vitality score, this month's budgets, and the way to each
 * tool. The two reads fail separately, so one outage does not hide the other.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card } from "../../src/components/Card";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { EmptyNotice } from "../../src/components/financial/EmptyNotice";
import { lightTheme as theme } from "../../src/constants/theme";
import {
  budgetApi,
  vitalityApi,
  type BudgetOverviewData,
  type VitalityData,
} from "../../src/services/api/financial";
import type { ApiResponse } from "../../src/services/api/types";
import { formatMoney } from "../../src/utils/money";

const TOOLS: { title: string; description: string; route: Href }[] = [
  {
    title: "Coach",
    description: "Ask a question about your money",
    route: "/coach",
  },
  {
    title: "Money chat",
    description: "Your saved conversation",
    route: "/financial-intelligence/chat",
  },
  {
    title: "Budgets",
    description: "Spending against each limit you set",
    route: "/budgeting",
  },
  {
    title: "Spending",
    description: "Where your money went",
    route: "/insights/spending",
  },
  {
    title: "Debt payoff",
    description: "Compare ways to pay down what you owe",
    route: "/financial/debt",
  },
  {
    title: "Goals",
    description: "What you are saving for",
    route: "/financial/goals",
  },
  {
    title: "Bill negotiation",
    description: "Scripts for asking for a lower bill",
    route: "/financial-intelligence/bill-negotiator",
  },
];

type Loaded<T> = "loading" | "failed" | T;

async function read<T>(request: Promise<ApiResponse<T>>): Promise<Loaded<T>> {
  try {
    const res = await request;
    return res.success && res.data ? res.data : "failed";
  } catch {
    return "failed";
  }
}

function Section<T extends object>({
  title,
  value,
  failure,
  onRetry,
  children,
}: {
  title: string;
  value: Loaded<T>;
  failure: string;
  onRetry: () => void;
  children: (value: T) => React.ReactNode;
}) {
  const body = () => {
    if (value === "loading") return <Text style={styles.note}>Loading...</Text>;
    if (value === "failed") {
      return (
        <EmptyNotice
          message={failure}
          actionLabel="Try again"
          onAction={onRetry}
        />
      );
    }
    return children(value as T);
  };
  return (
    <Card style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">
        {title}
      </Text>
      {body()}
    </Card>
  );
}

export default function FinancialIntelligenceScreen() {
  const [vitality, setVitality] = useState<Loaded<VitalityData>>("loading");
  const [budget, setBudget] = useState<Loaded<BudgetOverviewData>>("loading");

  const loadVitality = useCallback(async () => {
    setVitality("loading");
    setVitality(await read(vitalityApi.get()));
  }, []);
  const loadBudget = useCallback(async () => {
    setBudget("loading");
    setBudget(await read(budgetApi.getBudgetSummary()));
  }, []);

  useEffect(() => {
    loadVitality();
    loadBudget();
  }, [loadVitality, loadBudget]);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Money tools" />
      <ScrollView contentContainerStyle={styles.content}>
        <Section
          title="Financial vitality"
          value={vitality}
          failure="We could not load your score."
          onRetry={loadVitality}
        >
          {({ score }) =>
            score === null ? (
              <EmptyNotice
                message="There is not enough linked data to work out a score."
                actionLabel="Link an account"
                onAction={() => router.push("/financial/accounts")}
              />
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Score ${score} out of 100. See details`}
                onPress={() => router.push("/dashboard/vitality")}
                style={styles.target}
              >
                <Text style={styles.figure}>{score}/100</Text>
                <Text style={styles.link}>See details</Text>
              </TouchableOpacity>
            )
          }
        </Section>
        <Section
          title="This month's budgets"
          value={budget}
          failure="We could not load your budgets."
          onRetry={loadBudget}
        >
          {({ totalBudgeted, totalSpent, totalRemaining }) =>
            totalBudgeted === 0 ? (
              <EmptyNotice
                message="You have not set a budget yet."
                actionLabel="Set a budget"
                onAction={() => router.push("/budgeting")}
              />
            ) : (
              <>
                <Text style={styles.figure}>
                  {formatMoney(totalSpent, 0)} of{" "}
                  {formatMoney(totalBudgeted, 0)}
                </Text>
                <Text style={styles.note}>
                  {totalRemaining >= 0
                    ? `${formatMoney(totalRemaining, 0)} left`
                    : `${formatMoney(-totalRemaining, 0)} over`}
                </Text>
              </>
            )
          }
        </Section>
        <Text style={styles.heading} accessibilityRole="header">
          Tools
        </Text>
        {TOOLS.map(({ title, description, route }) => (
          <TouchableOpacity
            key={title}
            accessibilityRole="button"
            accessibilityLabel={`${title}. ${description}`}
            onPress={() => router.push(route)}
            style={styles.tool}
          >
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>{title}</Text>
              <Text style={styles.note}>{description}</Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={theme.colors.textSecondary}
            />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingTop: 0 },
  card: { marginBottom: theme.spacing.md },
  heading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  figure: {
    fontSize: 28,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  note: { fontSize: 13, lineHeight: 19, color: theme.colors.textSecondary },
  target: { minHeight: 44 },
  link: {
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primaryDark,
  },
  tool: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  toolText: { flex: 1 },
  toolTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
});
