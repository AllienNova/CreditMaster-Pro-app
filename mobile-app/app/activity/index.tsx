/**
 * Activity feed (GET /activity, stored notifications). Only what the server
 * sent is shown; an item of an unknown type gets a neutral icon.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {
  Chip,
  ErrorState,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { lightTheme } from "../../src/constants/theme";
import { activityApi, ACTIVITY_TYPES } from "../../src/services/api/activity";
import type { ActivityItem, ActivityType } from "../../src/services/api/activity";

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

// Per-type display: filter label + list icon/color, driven off the real activity
// `type`. `other` is the neutral floor an unrecognized type maps to — a default
// dot icon, never a fabricated category. Colors preserve the screen's prior
// palette (dispute=orange, payment=green, document=purple).
const TYPE_DISPLAY: Record<
  ActivityType,
  { label: string; icon: IoniconName; color: string }
> = {
  dispute_update: { label: "Disputes", icon: "document-text", color: "#FF9800" },
  payment_success: { label: "Payments", icon: "card", color: "#00AA00" },
  document_uploaded: { label: "Documents", icon: "folder", color: "#9C27B0" },
  tip: { label: "Tips", icon: "bulb", color: "#0066CC" },
  other: { label: "Other", icon: "ellipse", color: "#666" },
};

// Filter chips: "All" plus one chip per real type (derived from ACTIVITY_TYPES so
// the filters can never drift from the contract). `other` items are only shown
// under "All" — they belong to no specific real category.
const FILTERS: { key: "all" | ActivityType; label: string }[] = [
  { key: "all", label: "All" },
  ...ACTIVITY_TYPES.map((t) => ({ key: t, label: TYPE_DISPLAY[t].label })),
];

// createdAt arrives as an ISO string; render a compact locale date. Absent or
// unparseable -> "" so the row omits the time line rather than showing a fake one.
function formatActivityTime(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString();
}

export default function ActivityScreen() {
  const [activities, setActivities] = useState<ActivityItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<"all" | ActivityType>("all");

  const fetchActivities = useCallback(async () => {
    const res = await activityApi.getActivity();
    if (res.success && res.data) {
      setActivities(res.data.activities);
      setError(null);
    } else {
      setError(res.error?.message ?? "Unable to load your activity.");
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    // A rejected request must not leave a permanent spinner (G-033).
    try {
      await fetchActivities();
    } finally {
      setLoading(false);
    }
  }, [fetchActivities]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchActivities();
    } finally {
      setRefreshing(false);
    }
  }, [fetchActivities]);

  if (activities === null) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <ScreenHeader title="Activity" />
        {loading ? (
          <LoadingState label="Loading activity..." testID="activity-loading" />
        ) : (
          <ErrorState
            message={error ?? "Unable to load your activity."}
            onRetry={load}
            testID="activity-error"
          />
        )}
      </SafeAreaView>
    );
  }

  const items = activities;
  const filteredActivities =
    filter === "all" ? items : items.filter((a) => a.type === filter);
  const filterLabel = FILTERS.find((f) => f.key === filter)?.label ?? "";

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Activity" />

      <View style={styles.filters}>
        {FILTERS.map(({ key, label }) => (
          <Chip
            key={key}
            label={label}
            selected={filter === key}
            onPress={() => setFilter(key)}
          />
        ))}
      </View>

      <ScrollView
        style={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {error ? (
          <ErrorState
            message="This could not be updated. These are the last items loaded."
            onRetry={load}
          />
        ) : null}
        {items.length === 0 ? (
          <View style={styles.emptyState} testID="activity-empty">
            <Ionicons name="time-outline" size={48} color="#ccc" />
            <Text style={styles.emptyText}>No activity yet</Text>
          </View>
        ) : filteredActivities.length === 0 ? (
          <View style={styles.emptyState} testID="activity-filter-empty">
            <Ionicons name="funnel-outline" size={48} color="#ccc" />
            <Text style={styles.emptyText}>
              No {filterLabel.toLowerCase()} activity
            </Text>
          </View>
        ) : (
          filteredActivities.map((activity) => {
            const display = TYPE_DISPLAY[activity.type];
            const time = formatActivityTime(activity.createdAt);
            return (
              <View
                key={activity.id}
                style={styles.activityItem}
                accessible
              >
                <View
                  style={[
                    styles.iconContainer,
                    { backgroundColor: `${display.color}15` },
                  ]}
                >
                  <Ionicons
                    name={display.icon}
                    size={20}
                    color={display.color}
                  />
                </View>
                <View style={styles.activityContent}>
                  <Text style={styles.activityTitle}>{activity.title}</Text>
                  {activity.message ? (
                    <Text style={styles.activityDesc}>{activity.message}</Text>
                  ) : null}
                  {time ? (
                    <Text style={styles.activityTime}>{time}</Text>
                  ) : null}
                </View>
                {!activity.read ? (
                  <Text
                    style={styles.unread}
                    testID={`activity-unread-${activity.id}`}
                  >
                    Unread
                  </Text>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const { colors, spacing } = lightTheme;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    padding: spacing.md,
  },
  list: { flex: 1, padding: spacing.md },
  activityItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  activityContent: { flex: 1 },
  activityTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  activityDesc: { fontSize: 14, color: colors.textSecondary, marginTop: 2 },
  activityTime: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  unread: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.text,
    marginLeft: spacing.sm,
  },
  emptyState: { alignItems: "center", paddingVertical: 48 },
  emptyText: { fontSize: 14, color: colors.textSecondary, marginTop: 12 },
});
