/**
 * Subscriptions on the dashboard: a read-only summary of the recurring charges
 * in the tracker. Every total is worked out from the rows shown.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card } from "../../src/components/Card";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { EmptyNotice } from "../../src/components/financial/EmptyNotice";
import { lightTheme as theme } from "../../src/constants/theme";
import {
  subscriptionTrackerApi,
  type TrackedSubscription,
  type TrackedSubscriptionStatus,
} from "../../src/services/api/financial";
import { formatLabel, formatMoney } from "../../src/utils/money";

const TITLE = "Subscriptions";
const TRACKER = "/budgeting/subscriptions";
const LOAD_FAILED = "We could not load your subscriptions.";
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MONTHS_PER_YEAR = 12;

const STATUS_LABEL: Record<TrackedSubscriptionStatus, string> = {
  active: "Active",
  paused: "Paused",
  pending_cancellation: "Cancellation pending",
  cancelled: "Cancelled",
};

function nextChargeText(date: string | null): string | null {
  if (!date) return null;
  const days = Math.ceil((Date.parse(date) - Date.now()) / MS_PER_DAY);
  if (days < 0) return null;
  if (days === 0) return "Next charge today";
  return `Next charge in ${days} ${days === 1 ? "day" : "days"}`;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={styles.stat}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function SubscriptionRow({ item }: { item: TrackedSubscription }) {
  const next =
    item.status === "active" ? nextChargeText(item.nextBillingDate) : null;
  return (
    <Card style={styles.card}>
      <View style={styles.rowTop}>
        <Text style={styles.name}>{item.name}</Text>
        <Text style={styles.name}>{formatMoney(item.amount)}</Text>
      </View>
      <Text style={styles.detail}>
        {formatLabel(item.category)}. {formatLabel(item.frequency)}.{" "}
        {STATUS_LABEL[item.status]}.
      </Text>
      {next ? <Text style={styles.detail}>{next}</Text> : null}
    </Card>
  );
}

export default function DashboardSubscriptionsScreen() {
  const [items, setItems] = useState<TrackedSubscription[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await subscriptionTrackerApi
      .getAll()
      .catch(() => ({ success: false as const, data: undefined }));
    setItems(res.success && res.data ? res.data : null);
    setFailed(!res.success || !res.data);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (failed) {
    return (
      <ScreenError
        title={TITLE}
        message={LOAD_FAILED}
        onRetry={load}
        testID="dashboard-subscriptions-error"
      />
    );
  }
  if (!items) {
    return (
      <ScreenLoading
        title={TITLE}
        message="Loading subscriptions..."
        testID="dashboard-subscriptions-loading"
      />
    );
  }

  const active = items.filter((s) => s.status === "active");
  const yearly = active.reduce((sum, s) => sum + s.annualCost, 0);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title={TITLE} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {items.length === 0 ? (
          <EmptyNotice
            testID="dashboard-subscriptions-empty"
            title="No subscriptions tracked yet"
            message="Recurring charges found in your transactions can be reviewed on the subscription tracker."
            actionLabel="Open the subscription tracker"
            onAction={() => router.push(TRACKER)}
          />
        ) : (
          <>
            <Card style={[styles.card, styles.stats]}>
              <Stat label="Active" value={String(active.length)} />
              <Stat
                label="Per month"
                value={formatMoney(yearly / MONTHS_PER_YEAR)}
              />
              <Stat label="Per year" value={formatMoney(yearly)} />
            </Card>
            {items.map((item) => (
              <SubscriptionRow key={item.id} item={item} />
            ))}
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.link}
              onPress={() => router.push(TRACKER)}
            >
              <Text style={styles.linkText}>Open the subscription tracker</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingTop: 0 },
  card: { marginBottom: theme.spacing.md },
  stats: { flexDirection: "row" },
  stat: { flex: 1 },
  statValue: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  statLabel: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  name: {
    flexShrink: 1,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
  detail: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primaryDark,
  },
});
