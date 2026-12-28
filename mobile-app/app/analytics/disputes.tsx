/**
 * Dispute Analytics — counts over the caller's OWN disputes.
 *
 * WHAT THIS REPLACED. Three fixtures with no request: 24 disputes of which 18
 * successful, a per-type table topped by "Late Payments 8, 87% success", and
 * six months of filed/resolved bars. Every user saw the same imagined dispute
 * history — including users who had never filed one, who were shown a 75%
 * success rate they had no part in.
 *
 * WHERE THE DATA COMES FROM. There is no aggregates endpoint and none is
 * needed: GET /api/disputes returns the caller's disputes, user-scoped
 * server-side, and every figure here is a count over that list.
 * summarizeDisputes does the arithmetic in one testable place
 * (services/api/disputes.ts) rather than inside this component.
 *
 * A SUCCESS RATE OVER NOTHING IS NOT ZERO. A type with no decided dispute
 * gets a null rate and renders "Open", not "0%": zero reads as "we tried and
 * failed" when the truth is "still open". The count travels beside every rate
 * so a reader can see that a 100% is 1 of 1.
 */

import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { formatLabel } from "../../src/utils/money";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { Card } from "../../src/components/Card";
import {
  disputeApi,
  summarizeDisputes,
  type DisputeAnalytics,
} from "../../src/services/api/disputes";

/** How many disputes to pull for the aggregates. */
const ANALYTICS_PAGE_SIZE = 200;

/** Height of the tallest monthly bar. */
const MAX_BAR_HEIGHT = 100;

export default function DisputeAnalyticsScreen() {
  const [analytics, setAnalytics] = useState<DisputeAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    const res = await disputeApi
      .getAll({ limit: ANALYTICS_PAGE_SIZE })
      .catch(() => null);

    if (!res?.success || !res.data) {
      // Not zeroes. "You have filed no disputes" and "we could not read your
      // disputes" lead to opposite actions.
      setError("We could not load your dispute history.");
      setLoading(false);
      return;
    }

    setAnalytics(summarizeDisputes(res.data.items ?? []));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const stats = analytics?.stats ?? {
    total: 0,
    successful: 0,
    pending: 0,
    rejected: 0,
  };
  const byType = analytics?.byType ?? [];
  const monthly = analytics?.monthly ?? [];

  // Null, not 0, when nothing has been filed. The old expression divided by
  // DISPUTE_STATS.total, which the fixture guaranteed was 24 — so the NaN
  // this produces for a real new user was never reachable.
  // Open disputes are left out: counting them would show them as lost.
  const decided = byType.reduce((sum, t) => sum + t.resolved, 0);
  const successRate =
    decided > 0 ? Math.round((stats.successful / decided) * 100) : null;
  const tallest = Math.max(1, ...monthly.flatMap((m) => [m.filed, m.resolved]));

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <ScreenHeader title="Dispute Analytics" />

        {stats.total > 0 && !error ? (
          <>
            {/* Success Rate */}
            <Card style={styles.successCard}>
              <View style={styles.successCircle}>
                <Text style={styles.successValue}>
                  {successRate === null ? "None yet" : `${successRate}%`}
                </Text>
                <Text style={styles.successLabel}>Corrected or removed</Text>
              </View>
              <View style={styles.statsGrid}>
                <View style={styles.statItem}>
                  <Text style={styles.statValue}>{stats.total}</Text>
                  <Text style={styles.statLabel}>Total</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: "#22C55E" }]}>
                    {stats.successful}
                  </Text>
                  <Text style={styles.statLabel}>Corrected</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: "#F59E0B" }]}>
                    {stats.pending}
                  </Text>
                  <Text style={styles.statLabel}>Pending</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: "#EF4444" }]}>
                    {stats.rejected}
                  </Text>
                  <Text style={styles.statLabel}>Rejected</Text>
                </View>
              </View>
            </Card>

            {/* Monthly Chart */}
            <Card style={styles.chartCard}>
              <Text accessibilityRole="header" style={styles.chartTitle}>
                Activity by month
              </Text>
              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View
                    style={[
                      styles.legendDot,
                      { backgroundColor: theme.colors.primary },
                    ]}
                  />
                  <Text style={styles.legendText}>Filed</Text>
                </View>
                <View style={styles.legendItem}>
                  <View
                    style={[styles.legendDot, { backgroundColor: "#22C55E" }]}
                  />
                  <Text style={styles.legendText}>Resolved</Text>
                </View>
              </View>
              <View style={styles.chart}>
                {monthly.map((data) => (
                  <View key={data.month} style={styles.chartColumn}>
                    <View style={styles.barGroup}>
                      <View
                        style={[
                          styles.bar,
                          {
                            height: (data.filed / tallest) * MAX_BAR_HEIGHT,
                            backgroundColor: theme.colors.primary,
                          },
                        ]}
                      />
                      <View
                        style={[
                          styles.bar,
                          {
                            height: (data.resolved / tallest) * MAX_BAR_HEIGHT,
                            backgroundColor: "#22C55E",
                          },
                        ]}
                      />
                    </View>
                    <Text style={styles.barLabel}>{data.month}</Text>
                  </View>
                ))}
              </View>
            </Card>
          </>
        ) : null}

        {loading ? (
          <Card>
            <Text style={styles.emptyText}>Loading your disputes...</Text>
          </Card>
        ) : error ? (
          <Card>
            <Text style={styles.emptyText}>{error}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              hitSlop={12}
              onPress={load}
            >
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </Card>
        ) : stats.total === 0 ? (
          <Card>
            <Text style={styles.emptyText}>
              You have not filed any disputes yet. Once you do, their outcomes
              appear here.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              hitSlop={12}
              onPress={() => router.push("/(tabs)/disputes")}
            >
              <Text style={styles.retryText}>Go to disputes</Text>
            </TouchableOpacity>
          </Card>
        ) : null}

        {/* By Type */}
        {byType.length > 0 ? (
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Results by type
          </Text>
        ) : null}
        {byType.map((item) => (
          <Card key={item.type} style={styles.typeCard}>
            <View style={styles.typeHeader}>
              <Text style={styles.typeName}>{formatLabel(item.type)}</Text>
              {/* Both numbers: a 100% rate over one decided dispute should
                  not look like a track record. */}
              <Text style={styles.typeCount}>
                {item.count} {item.count === 1 ? "dispute" : "disputes"}
                {item.resolved > 0 ? `, ${item.resolved} decided` : ""}
              </Text>
            </View>
            <View style={styles.typeProgress}>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      // 0-width bar for an undecided type, and no colour
                      // claim either — "0%" would read as a loss.
                      width: `${item.successRate ?? 0}%`,
                      backgroundColor:
                        item.successRate === null
                          ? theme.colors.borderLight
                          : item.successRate >= 75
                            ? "#22C55E"
                            : item.successRate >= 50
                              ? "#F59E0B"
                              : "#EF4444",
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  styles.typeRate,
                  {
                    // Neutral for an undecided type. Colouring it red would
                    // state a failure that has not happened.
                    color:
                      item.successRate === null
                        ? theme.colors.textSecondary
                        : item.successRate >= 75
                          ? "#22C55E"
                          : item.successRate >= 50
                            ? "#F59E0B"
                            : "#EF4444",
                  },
                ]}
              >
                {item.successRate === null ? "Open" : `${item.successRate}%`}
              </Text>
            </View>
          </Card>
        ))}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1, padding: theme.spacing.lg },
  successCard: { marginBottom: theme.spacing.md },
  successCircle: { alignItems: "center", paddingVertical: theme.spacing.lg },
  successValue: { fontSize: 48, fontWeight: "700", color: "#22C55E" },
  successLabel: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  statsGrid: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing.md,
  },
  statItem: { flex: 1, alignItems: "center" },
  statValue: { fontSize: 20, fontWeight: "700", color: theme.colors.text },
  statLabel: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  chartCard: { marginBottom: theme.spacing.lg },
  chartTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  legendRow: { flexDirection: "row", marginBottom: theme.spacing.md },
  legendItem: { flexDirection: "row", alignItems: "center", marginRight: 16 },
  legendDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  legendText: { fontSize: 12, color: theme.colors.textSecondary },
  chart: { flexDirection: "row", height: 120, alignItems: "flex-end" },
  chartColumn: { flex: 1, alignItems: "center" },
  barGroup: { flexDirection: "row", alignItems: "flex-end" },
  bar: { width: 12, marginHorizontal: 2, borderRadius: 3 },
  barLabel: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 6 },
  emptyText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    textAlign: "center",
    paddingVertical: theme.spacing.md,
  },
  retryText: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.primary,
    textAlign: "center",
    marginTop: theme.spacing.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
    marginTop: theme.spacing.md,
  },
  typeCard: { marginBottom: theme.spacing.sm },
  typeHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  typeName: { fontSize: 14, fontWeight: "600", color: theme.colors.text },
  typeCount: { fontSize: 12, color: theme.colors.textSecondary },
  typeProgress: { flexDirection: "row", alignItems: "center" },
  progressBar: {
    flex: 1,
    height: 8,
    backgroundColor: theme.colors.border,
    borderRadius: 4,
    marginRight: 12,
  },
  progressFill: { height: "100%", borderRadius: 4 },
  typeRate: { fontSize: 14, fontWeight: "600", width: 40, textAlign: "right" },
});
