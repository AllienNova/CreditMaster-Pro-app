/**
 * Fynvita Dashboard Analytics Screen
 * Credit analytics with score progress, dispute stats, and recommendations.
 *
 * Data comes from GET /api/user/analytics. Score history and dispute counts are
 * the caller's own; the factor weights and tips are general and labelled so.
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
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenError } from "../../src/components/ScreenError";
import { lightTheme as theme } from "../../src/constants/theme";
import { Card } from "../../src/components/Card";
import { userAnalyticsApi } from "../../src/services/api/user";
import type { UserAnalytics } from "../../src/services/api/user";
import { ScreenLoading } from "../../src/components/ScreenLoading";

const TIME_RANGES = [
  { value: "3m", label: "3 months" },
  { value: "6m", label: "6 months" },
  { value: "1y", label: "1 year" },
] as const;
type TimeRange = (typeof TIME_RANGES)[number]["value"];

export default function DashboardAnalyticsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<UserAnalytics | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>("6m");

  const fetchAnalytics = useCallback(async () => {
    const response = await userAnalyticsApi.getAnalytics(timeRange);
    if (response.success && response.data) {
      setData(response.data);
      setError(null);
    } else {
      setError(response.error?.message ?? "Unable to load analytics.");
    }
  }, [timeRange]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    // try/finally: a REJECTED request used to skip setLoading(false)
    // entirely, leaving a permanent spinner the user cannot escape —
    // indistinguishable from a slow network. See G-033.
    try {
      await fetchAnalytics();
    } finally {
      setLoading(false);
    }
  }, [fetchAnalytics]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAnalytics();
    setRefreshing(false);
  };

  if (loading && !data) {
    return (
      <ScreenLoading
        title="Credit Analytics"
        message="Loading analytics..."
        testID="dashboard-analytics-loading"
      />
    );
  }

  if (error && !data) {
    return (
      <ScreenError
        title="Credit Analytics"
        message={error}
        onRetry={loadAnalytics}
        testID="dashboard-analytics-error"
      />
    );
  }

  // Unreachable once a fetch succeeds (success populates data); narrows the type.
  if (!data) return null;

  const { creditHistory, disputeStats, scoreFactors, recommendations } = data;
  const hasHistory = creditHistory.length > 0;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
          </TouchableOpacity>
          <View style={styles.headerContent}>
            <Text style={styles.title}>Credit Analytics</Text>
            <Text style={styles.subtitle}>Your credit health overview</Text>
          </View>
        </View>

        <View style={styles.ranges} accessibilityRole="radiogroup">
          {TIME_RANGES.map(({ value, label }) => {
            const selected = value === timeRange;
            return (
              <TouchableOpacity
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.range, selected && styles.rangeSelected]}
                onPress={() => setTimeRange(value)}
              >
                <Text
                  style={[
                    styles.rangeText,
                    selected && styles.rangeTextSelected,
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {error ? (
          <Text style={styles.refreshError} accessibilityRole="alert">
            We could not update these figures. Pull down to try again.
          </Text>
        ) : null}

        {/* Score Progress Chart */}
        <Card style={styles.chartCard}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Credit Score Progress
          </Text>
          {/* Bureaus are averaged per month, so a difference between two months
              can be a change of bureau, not of score: no "points gained". */}
          <Text style={styles.caption}>
            Average of the bureau scores recorded each month
          </Text>
          {hasHistory ? (
            <>
              <View style={styles.chartContainer}>
                {creditHistory.map((item, i) => (
                  <View key={i} style={styles.barColumn}>
                    <Text style={styles.barValue}>{item.score}</Text>
                    <View
                      style={[
                        styles.bar,
                        { height: ((item.score - 300) / 550) * 120 },
                      ]}
                    />
                    <Text style={styles.barLabel}>{item.date}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <View style={styles.chartEmpty} testID="dashboard-analytics-empty">
              <Ionicons
                name="stats-chart-outline"
                size={36}
                color={theme.colors.textSecondary}
              />
              <Text style={styles.chartEmptyText}>
                No credit scores were recorded in this period.
              </Text>
            </View>
          )}
        </Card>

        {/* Dispute Stats */}
        <Card style={styles.statsCard}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Dispute Performance
          </Text>
          <View style={styles.statsGrid}>
            <View
              style={[
                styles.statBox,
                { backgroundColor: `${theme.colors.primary}10` },
              ]}
            >
              <Text style={[styles.statValue, { color: theme.colors.primary }]}>
                {disputeStats.total}
              </Text>
              <Text style={styles.statLabel}>Total</Text>
            </View>
            <View
              style={[
                styles.statBox,
                { backgroundColor: `${theme.colors.success}10` },
              ]}
            >
              <Text style={[styles.statValue, { color: theme.colors.success }]}>
                {disputeStats.resolved}
              </Text>
              <Text style={styles.statLabel}>Resolved</Text>
            </View>
            <View
              style={[
                styles.statBox,
                { backgroundColor: `${theme.colors.warning}10` },
              ]}
            >
              <Text style={[styles.statValue, { color: theme.colors.warning }]}>
                {disputeStats.pending}
              </Text>
              <Text style={styles.statLabel}>Pending</Text>
            </View>
            <View
              style={[
                styles.statBox,
                { backgroundColor: `${theme.colors.secondary}10` },
              ]}
            >
              <Text
                style={[styles.statValue, { color: theme.colors.secondary }]}
              >
                {disputeStats.successRate}%
              </Text>
              <Text style={styles.statLabel}>Success</Text>
            </View>
          </View>
        </Card>

        {/* Score Factors */}
        {scoreFactors.length > 0 && (
          <Card style={styles.factorsCard}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              What scores are based on
            </Text>
            <Text style={styles.caption}>
              General weights, the same for everyone. This is not a reading of
              your own report.
            </Text>
            {scoreFactors.map((factor, i) => (
              <View key={i} style={styles.factorRow}>
                <Text style={styles.factorName}>{factor.factor}</Text>
                <View style={styles.factorBar}>
                  <View
                    style={[
                      styles.factorFill,
                      {
                        width: `${factor.impact}%`,
                        backgroundColor: theme.colors.primary,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.factorPercent}>{factor.impact}%</Text>
              </View>
            ))}
          </Card>
        )}

        {/* Recommendations — omitted when the endpoint returns none */}
        {recommendations.length > 0 && (
          <Card style={styles.recommendationsCard}>
            <View style={styles.recommendationsHeader}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Credit-building tips
              </Text>
            </View>
            {recommendations.map((rec, i) => (
              <View key={i} style={styles.recommendationItem}>
                <Ionicons name="bulb" size={18} color={theme.colors.primary} />
                <Text style={styles.recommendationText}>{rec}</Text>
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: theme.spacing.lg,
  },
  backButton: {
    padding: theme.spacing.sm,
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
  },
  headerContent: { flex: 1, marginLeft: theme.spacing.sm },
  title: { fontSize: 24, fontWeight: "700", color: theme.colors.text },
  subtitle: { fontSize: 14, color: theme.colors.textSecondary },
  ranges: {
    flexDirection: "row",
    gap: theme.spacing.sm,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  range: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
  },
  rangeSelected: {
    borderColor: theme.colors.primaryDark,
    backgroundColor: theme.colors.primaryDark,
  },
  rangeText: { fontSize: 13, color: theme.colors.text, fontWeight: "600" },
  rangeTextSelected: { color: theme.colors.white },
  refreshError: {
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    fontSize: 13,
    color: theme.colors.error,
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  chartCard: {
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  chartContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    height: 160,
    paddingTop: 20,
  },
  barColumn: { alignItems: "center", flex: 1 },
  barValue: {
    fontSize: 10,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: 4,
  },
  bar: { width: 24, backgroundColor: theme.colors.primary, borderRadius: 4 },
  barLabel: { fontSize: 10, color: theme.colors.textSecondary, marginTop: 4 },
  chartEmpty: {
    alignItems: "center",
    paddingVertical: theme.spacing.lg,
  },
  chartEmptyText: {
    marginTop: theme.spacing.sm,
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: "center",
    lineHeight: 18,
  },
  statsCard: {
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  statsGrid: { flexDirection: "row", flexWrap: "wrap" },
  statBox: {
    width: "48%",
    padding: theme.spacing.md,
    borderRadius: 12,
    alignItems: "center",
    margin: "1%",
  },
  statValue: { fontSize: 24, fontWeight: "700" },
  statLabel: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  factorsCard: {
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  factorRow: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  factorName: { width: 100, fontSize: 12, color: theme.colors.textSecondary },
  factorBar: {
    flex: 1,
    height: 8,
    backgroundColor: theme.colors.border,
    borderRadius: 4,
    marginHorizontal: 8,
  },
  factorFill: { height: 8, borderRadius: 4 },
  factorPercent: {
    width: 35,
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.text,
    textAlign: "right",
  },
  recommendationsCard: {
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.xl,
    padding: theme.spacing.lg,
  },
  recommendationsHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: theme.spacing.md,
  },
  recommendationItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: `${theme.colors.primary}08`,
    padding: theme.spacing.md,
    borderRadius: 8,
    marginBottom: 8,
  },
  recommendationText: {
    flex: 1,
    fontSize: 13,
    color: theme.colors.text,
    marginLeft: 8,
    lineHeight: 18,
  },
});
