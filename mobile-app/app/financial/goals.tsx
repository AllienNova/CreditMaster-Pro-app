/**
 * Fynvita Goals Screen
 * Goal cards with progress, create wizard, milestone tracking
 */

import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { router, Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { ScreenError } from "../../src/components/ScreenError";
import { formatMoney } from "../../src/utils/money";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { Card } from "../../src/components/Card";
import { EmptyState } from "../../src/components/EmptyState";
import { useGoalStore } from "../../src/store/goalStore";

const GOAL_COLORS: Record<string, string> = {
  emergency_fund: "#22C55E",
  savings: "#3B82F6",
  debt_payoff: "#EF4444",
  investment: "#8B5CF6",
  purchase: "#F59E0B",
  retirement: "#06B6D4",
  vacation: "#3B82F6",
  education: "#8B5CF6",
  home: "#F59E0B",
  other: "#6B7280",
};

const GOAL_ICONS: Record<string, string> = {
  emergency_fund: "shield-checkmark",
  savings: "wallet",
  debt_payoff: "card",
  investment: "trending-up",
  purchase: "cart",
  retirement: "home",
  vacation: "airplane",
  education: "school",
  home: "home",
  other: "flag",
};

const CATEGORIES = ["all", "savings", "debt", "investment", "purchase"];

function mapGoalTypeToCategory(
  type: string | undefined,
): "savings" | "debt" | "investment" | "purchase" {
  if (type === "debt_payoff") return "debt";
  if (type === "investment") return "investment";
  if (type === "purchase") return "purchase";
  return "savings";
}

export default function GoalsScreen() {
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [refreshing, setRefreshing] = useState(false);

  const { goals, isLoadingGoals, error, fetchGoals } = useGoalStore();

  useEffect(() => {
    fetchGoals();
  }, [fetchGoals]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchGoals();
    setRefreshing(false);
  }, [fetchGoals]);

  const filteredGoals =
    selectedCategory === "all"
      ? goals
      : goals.filter((g) => mapGoalTypeToCategory(g.type) === selectedCategory);
  const totalTarget = goals.reduce((sum, g) => sum + g.targetAmount, 0);
  const totalSaved = goals.reduce((sum, g) => sum + g.currentAmount, 0);
  const monthlyTotal = goals.reduce(
    (sum, g) => sum + (g.monthlyContribution ?? 0),
    0,
  );
  const overallProgress =
    totalTarget > 0 ? Math.round((totalSaved / totalTarget) * 100) : 0;

  if (isLoadingGoals && goals.length === 0) {
    return (
      <ScreenLoading title="Financial Goals" message="Loading your goals..." />
    );
  }

  if (error && goals.length === 0) {
    return (
      <ScreenError
        title="Financial Goals"
        message="We could not load your goals."
        onRetry={fetchGoals}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.primary]}
          />
        }
      >
        {/* Header */}
        <ScreenHeader
          title="Financial Goals"
          right={
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Create a goal"
              hitSlop={12}
              onPress={() => router.push("/financial/create-goal")}
            >
              <Ionicons
                name="add-circle-outline"
                size={24}
                color={theme.colors.primary}
              />
            </TouchableOpacity>
          }
        />

        {goals.length === 0 ? (
          <EmptyState
            type="no-goals"
            icon="flag-outline"
            title="No goals yet"
            description="Name what you are saving for and record what you put aside."
            actionLabel="Create Goal"
            onAction={() => router.push("/financial/create-goal" as Href)}
          />
        ) : (
          <>
            {/* Overview Card */}
            <Card style={styles.overviewCard}>
              <View style={styles.overviewHeader}>
                <View>
                  <Text style={styles.overviewLabel}>Total Progress</Text>
                  <Text style={styles.overviewValue}>
                    ${totalSaved.toLocaleString()}{" "}
                    <Text style={styles.overviewTarget}>
                      / ${totalTarget.toLocaleString()}
                    </Text>
                  </Text>
                </View>
                <View style={styles.progressCircle}>
                  <Text style={styles.progressPercent}>{overallProgress}%</Text>
                </View>
              </View>
              <View style={styles.progressContainer}>
                <View
                  style={[
                    styles.progressBar,
                    { width: `${Math.min(overallProgress, 100)}%` },
                  ]}
                />
              </View>
              <View style={styles.overviewStats}>
                <View style={styles.overviewStat}>
                  <Ionicons
                    name="flag"
                    size={16}
                    color={theme.colors.primary}
                  />
                  <Text style={styles.statValue}>{goals.length}</Text>
                  <Text style={styles.statLabel}>Goals</Text>
                </View>
                <View style={styles.overviewStat}>
                  <Ionicons name="checkmark-circle" size={16} color="#22C55E" />
                  <Text style={styles.statValue}>
                    {goals.filter((g) => g.status === "completed").length}
                  </Text>
                  <Text style={styles.statLabel}>Completed</Text>
                </View>
                <View style={styles.overviewStat}>
                  <Ionicons name="trending-up" size={16} color="#3B82F6" />
                  <Text style={styles.statValue}>
                    {monthlyTotal > 0
                      ? formatMoney(monthlyTotal, 0)
                      : "Not set"}
                  </Text>
                  <Text style={styles.statLabel}>Monthly</Text>
                </View>
              </View>
            </Card>

            {/* Category Filter */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.filterScroll}
            >
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.filterChip,
                    selectedCategory === cat && styles.filterChipActive,
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selectedCategory === cat }}
                  hitSlop={8}
                  onPress={() => setSelectedCategory(cat)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      selectedCategory === cat && styles.filterChipTextActive,
                    ]}
                  >
                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Goals List */}
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              {filteredGoals.length}{" "}
              {filteredGoals.length === 1 ? "goal" : "goals"}
            </Text>
            {filteredGoals.map((goal) => {
              const progress =
                goal.targetAmount > 0
                  ? Math.round((goal.currentAmount / goal.targetAmount) * 100)
                  : 0;
              const goalType = goal.type || "other";
              const goalColor = GOAL_COLORS[goalType] || "#6B7280";
              const goalIcon = GOAL_ICONS[goalType] || "flag";
              const targetDateStr = goal.targetDate || goal.deadline || "";
              const formattedDate = targetDateStr
                ? new Date(targetDateStr).toLocaleDateString("en-US", {
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  })
                : "No deadline";
              const milestones = [
                { percent: 25, reached: progress >= 25 },
                { percent: 50, reached: progress >= 50 },
                { percent: 75, reached: progress >= 75 },
                { percent: 100, reached: progress >= 100 },
              ];
              return (
                <TouchableOpacity
                  key={goal.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${goal.name}, ${progress}% saved`}
                  onPress={() =>
                    router.push(`/financial/goal-detail?id=${goal.id}` as Href)
                  }
                >
                  <Card style={styles.goalCard}>
                    <View style={styles.goalHeader}>
                      <View
                        style={[
                          styles.goalIcon,
                          { backgroundColor: `${goalColor}15` },
                        ]}
                      >
                        <Ionicons
                          name={goalIcon as keyof typeof Ionicons.glyphMap}
                          size={24}
                          color={goalColor}
                        />
                      </View>
                      <View style={styles.goalInfo}>
                        <Text style={styles.goalName}>{goal.name}</Text>
                        <Text style={styles.goalTarget}>
                          Target: {formattedDate}
                        </Text>
                      </View>
                      <View style={styles.goalAmounts}>
                        <Text style={styles.goalCurrent}>
                          ${goal.currentAmount.toLocaleString()}
                        </Text>
                        <Text style={styles.goalTargetAmount}>
                          / ${goal.targetAmount.toLocaleString()}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.goalProgressContainer}>
                      <View
                        style={[
                          styles.goalProgress,
                          {
                            width: `${Math.min(progress, 100)}%`,
                            backgroundColor: goalColor,
                          },
                        ]}
                      />
                    </View>
                    <View style={styles.milestonesRow}>
                      {milestones.map((m, idx) => (
                        <View key={idx} style={styles.milestone}>
                          <View
                            style={[
                              styles.milestoneIcon,
                              m.reached && {
                                backgroundColor: goalColor,
                              },
                            ]}
                          >
                            {m.reached && (
                              <Ionicons
                                name="checkmark"
                                size={10}
                                color="#fff"
                              />
                            )}
                          </View>
                          <Text style={styles.milestoneText}>{m.percent}%</Text>
                        </View>
                      ))}
                    </View>
                    <View style={styles.goalFooter}>
                      <Text style={styles.contributionText}>
                        {goal.monthlyContribution
                          ? `${formatMoney(goal.monthlyContribution)} a month`
                          : "No monthly amount set"}
                      </Text>
                      <Text style={styles.progressText}>
                        {progress}% complete
                      </Text>
                    </View>
                  </Card>
                </TouchableOpacity>
              );
            })}
          </>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1, padding: theme.spacing.lg },
  overviewCard: { marginBottom: theme.spacing.lg },
  overviewHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  overviewLabel: { fontSize: 12, color: theme.colors.textSecondary },
  overviewValue: {
    fontSize: 24,
    fontWeight: "700",
    color: theme.colors.text,
    marginTop: 2,
  },
  overviewTarget: {
    fontSize: 14,
    fontWeight: "400",
    color: theme.colors.textSecondary,
  },
  progressCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  progressPercent: { fontSize: 16, fontWeight: "700", color: "#fff" },
  progressContainer: {
    height: 8,
    backgroundColor: theme.colors.border,
    borderRadius: 4,
    marginTop: theme.spacing.md,
  },
  progressBar: {
    height: "100%",
    backgroundColor: theme.colors.primary,
    borderRadius: 4,
  },
  overviewStats: {
    flexDirection: "row",
    marginTop: theme.spacing.md,
    paddingTop: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  overviewStat: { flex: 1, alignItems: "center" },
  statValue: {
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.text,
    marginTop: 4,
  },
  statLabel: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  filterScroll: { marginBottom: theme.spacing.md },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    marginRight: 8,
  },
  filterChipActive: { backgroundColor: theme.colors.primary },
  filterChipText: { fontSize: 13, color: theme.colors.textSecondary },
  filterChipTextActive: { color: "#fff" },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  goalCard: { marginBottom: theme.spacing.md },
  goalHeader: { flexDirection: "row", alignItems: "center" },
  goalIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  goalInfo: { flex: 1 },
  goalName: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  goalTarget: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  goalAmounts: { alignItems: "flex-end" },
  goalCurrent: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  goalTargetAmount: { fontSize: 11, color: theme.colors.textSecondary },
  goalProgressContainer: {
    height: 6,
    backgroundColor: theme.colors.border,
    borderRadius: 3,
    marginTop: theme.spacing.md,
  },
  goalProgress: { height: "100%", borderRadius: 3 },
  milestonesRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
  },
  milestone: { alignItems: "center" },
  milestoneIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: theme.colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  milestoneText: {
    fontSize: 9,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  goalFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: theme.spacing.md,
    paddingTop: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  contributionText: {
    fontSize: 12,
    color: theme.colors.primary,
    fontWeight: "500",
    marginLeft: 4,
  },
  progressText: { fontSize: 12, color: theme.colors.textSecondary },
});
