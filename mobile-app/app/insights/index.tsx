/**
 * Fynvita Financial Insights Hub
 *
 * Real-data wiring (PARITY-P1): the insights list is fetched from the same real
 * route the web /insights page renders (GET /api/ai/insights, withAuth) via
 * financialOverviewApi.getInsights, adapted web -> mobile by mapWebInsight. The
 * former hardcoded MOCK_INSIGHTS, HEALTH_SCORE card, QUICK_STATS row, and the fake
 * setTimeout load were removed. The health-score and quick-stats blocks were
 * deleted rather than faked: no mobile store or API service exposes a real
 * financial-health score (score + grade + change + breakdown) or those aggregate
 * stats, and /api/ai/insights carries neither. The Explore grid stays — it is pure
 * navigation (its former unread-count badges, which had no real source, were
 * removed). Nudges keep their existing hook; coaching has its own screen.
 */

import React, { useCallback, useEffect, useState } from "react";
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
import { lightTheme as theme } from "../../src/constants/theme";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { Card } from "../../src/components/Card";
import { NudgeToast } from "../../src/components/ai/NudgeToast";
import { useNudges } from "../../src/hooks/useNudges";
import { financialOverviewApi } from "../../src/services/api/financial";
import type { Insight, InsightType } from "../../src/services/api/financial";
import { toArray } from "../../src/store/toArray";

// Explore grid — pure navigation to insight sub-screens (every route exists).
const QUICK_ACTIONS: {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  route: string;
}[] = [
  {
    id: "alerts",
    label: "Alerts",
    icon: "notifications",
    color: "#EF4444",
    route: "/insights/alerts",
  },
  {
    id: "spending",
    label: "Spending",
    icon: "pie-chart",
    color: "#22C55E",
    route: "/insights/spending",
  },
  {
    id: "nudges",
    label: "Suggestions",
    icon: "bulb",
    color: "#F59E0B",
    route: "/insights/nudges",
  },
  {
    id: "coach",
    label: "Coach",
    icon: "school",
    color: "#6366F1",
    route: "/coach",
  },
];

const TYPE_ICONS: Record<InsightType, keyof typeof Ionicons.glyphMap> = {
  observation: "information-circle",
  suggestion: "bulb",
  warning: "warning",
  celebration: "trophy",
};

const TYPE_COLORS: Record<InsightType, string> = {
  observation: "#3B82F6",
  suggestion: "#22C55E",
  warning: "#F59E0B",
  celebration: "#8B5CF6",
};

export default function FinancialInsightsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [insights, setInsights] = useState<Insight[]>([]);
  const [error, setError] = useState<string | null>(null);

  const { activeNudge, respondToNudge } = useNudges();

  const loadInsights = useCallback(async () => {
    setLoading(true);
    // try/finally: a REJECTED request used to skip setLoading(false)
    // entirely, leaving a permanent spinner the user cannot escape —
    // indistinguishable from a slow network. See G-033.
    try {
      setError(null);
      const res = await financialOverviewApi.getInsights();
      if (res.success && res.data) {
        setInsights(toArray<Insight>(res?.data?.insights));
      } else {
        setError(res.error?.message ?? "Unable to load insights right now.");
      }
    } catch {
      setError("Unable to load insights right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadInsights();
    setRefreshing(false);
  };

  if (loading && insights.length === 0) {
    return (
      <ScreenLoading
        title="Financial Insights"
        message="Loading your insights..."
        testID="insights-loading"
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
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Header */}
        <ScreenHeader
          title="Financial Insights"
          right={
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Notification settings"
              hitSlop={12}
              onPress={() => router.push("/settings/notifications")}
            >
              <Ionicons
                name="settings-outline"
                size={24}
                color={theme.colors.textSecondary}
              />
            </TouchableOpacity>
          }
        />

        {/* Explore (navigation) */}
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Explore
        </Text>
        <View style={styles.quickActionsGrid}>
          {QUICK_ACTIONS.map((action) => (
            <TouchableOpacity
              key={action.id}
              accessibilityRole="button"
              style={[
                styles.quickActionCard,
                { backgroundColor: `${action.color}10` },
              ]}
              onPress={() => router.push(action.route as never)}
            >
              <View
                style={[
                  styles.quickActionIcon,
                  { backgroundColor: action.color },
                ]}
              >
                <Ionicons name={action.icon} size={22} color="#fff" />
              </View>
              <Text style={styles.quickActionLabel}>{action.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Active Nudge */}
        {activeNudge && (
          <NudgeToast
            nudge={activeNudge}
            onAccept={() => respondToNudge(activeNudge.id, "accepted")}
            onDismiss={() => respondToNudge(activeNudge.id, "dismissed")}
            onSnooze={() => respondToNudge(activeNudge.id, "snoozed")}
          />
        )}

        {/* Insights Feed */}
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Latest insights
        </Text>

        {error && insights.length === 0 ? (
          <View style={styles.stateBlock} testID="insights-error">
            <Ionicons
              name="cloud-offline-outline"
              size={48}
              color={theme.colors.textSecondary}
            />
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.retryButton}
              onPress={loadInsights}
            >
              <Text style={styles.retryText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : insights.length === 0 ? (
          <View style={styles.stateBlock} testID="insights-empty">
            <Text style={styles.emptyTitle}>No insights yet</Text>
            <Text style={styles.emptySubtitle}>
              Insights come from spending in your linked accounts.
            </Text>
          </View>
        ) : (
          insights.map((insight) => (
            <Card key={insight.id} style={styles.insightCard}>
              <View style={styles.insightHeader}>
                <View
                  style={[
                    styles.insightIcon,
                    { backgroundColor: `${TYPE_COLORS[insight.type]}15` },
                  ]}
                >
                  <Ionicons
                    name={TYPE_ICONS[insight.type]}
                    size={20}
                    color={TYPE_COLORS[insight.type]}
                  />
                </View>
                <View style={styles.insightContent}>
                  <View style={styles.insightTitleRow}>
                    <Text style={styles.insightTitle}>{insight.title}</Text>
                  </View>
                  <Text style={styles.insightDescription}>
                    {insight.description}
                  </Text>
                </View>
              </View>
            </Card>
          ))
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1, padding: theme.spacing.lg },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  quickActionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: -4,
    marginBottom: theme.spacing.lg,
  },
  quickActionCard: {
    width: "48%",
    marginHorizontal: "1%",
    marginBottom: 8,
    padding: theme.spacing.md,
    borderRadius: 12,
    alignItems: "center",
  },
  quickActionIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  quickActionLabel: {
    fontSize: 13,
    fontWeight: "500",
    color: theme.colors.text,
    marginTop: 8,
    textAlign: "center",
  },
  insightCard: { marginBottom: theme.spacing.sm },
  insightHeader: { flexDirection: "row" },
  insightIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  insightContent: { flex: 1 },
  insightTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  insightTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: theme.colors.text,
    flex: 1,
    marginRight: 8,
  },
  insightDescription: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  stateBlock: {
    alignItems: "center",
    paddingVertical: 40,
  },
  errorText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.md,
    textAlign: "center",
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: theme.colors.primary,
  },
  retryText: { color: "#FFFFFF", fontWeight: "600", fontSize: 14 },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.text,
    marginTop: theme.spacing.md,
  },
  emptySubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.sm,
    textAlign: "center",
  },
});
