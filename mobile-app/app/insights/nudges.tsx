/**
 * Suggestions the server has for this user: GET /api/ai/nudges. Answers are
 * recorded by useNudges. The app keeps no history of them, and notification
 * settings have their own screen.
 */

import React, { useCallback, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card } from "../../src/components/Card";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { EmptyNotice } from "../../src/components/financial/EmptyNotice";
import { lightTheme as theme } from "../../src/constants/theme";
import { useNudges } from "../../src/hooks/useNudges";
import { formatLabel } from "../../src/utils/money";

const TITLE = "Suggestions";

export default function NudgesScreen() {
  const { nudges, respondToNudge, fetchNudges, isLoading, error } = useNudges();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchNudges();
    setRefreshing(false);
  }, [fetchNudges]);

  if (isLoading && !refreshing) {
    return (
      <ScreenLoading
        title={TITLE}
        message="Loading suggestions..."
        testID="insights-nudges-loading"
      />
    );
  }
  if (error && nudges.length === 0) {
    return (
      <ScreenError
        title={TITLE}
        message={error}
        onRetry={fetchNudges}
        testID="insights-nudges-error"
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader
        title={TITLE}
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
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
          />
        }
      >
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {nudges.length === 0 ? (
          <EmptyNotice
            title="No suggestions right now"
            message="Your latest spending is on the insights screen."
            actionLabel="See insights"
            onAction={() => router.push("/insights")}
            testID="insights-nudges-empty"
          />
        ) : null}
        {nudges.map((nudge) => {
          const { id, title, message, nudgeType, actionLabel, actionRoute } =
            nudge;
          const answer =
            (response: "accepted" | "snoozed" | "dismissed") => () =>
              respondToNudge(id, response);
          return (
            <Card key={id} style={styles.card}>
              <Text style={styles.type}>{formatLabel(nudgeType)}</Text>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.message}>{message}</Text>
              <View style={styles.actions}>
                {actionLabel && actionRoute ? (
                  <Action
                    label={actionLabel}
                    onPress={() => {
                      respondToNudge(id, "accepted");
                      router.push(actionRoute as never);
                    }}
                  />
                ) : null}
                <Action label="Got it" onPress={answer("accepted")} />
                <Action label="Later" onPress={answer("snoozed")} />
                <Action label="Dismiss" onPress={answer("dismissed")} />
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      onPress={onPress}
      style={styles.action}
    >
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingTop: 0 },
  error: { color: theme.colors.error, marginBottom: theme.spacing.md },
  card: { marginBottom: theme.spacing.md },
  type: { fontSize: 12, color: theme.colors.textSecondary },
  title: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
  message: { fontSize: 14, lineHeight: 21, color: theme.colors.text },
  actions: { flexDirection: "row", flexWrap: "wrap" },
  action: {
    minHeight: 44,
    justifyContent: "center",
    marginRight: theme.spacing.lg,
  },
  actionText: {
    color: theme.colors.primaryDark,
    fontWeight: theme.fontWeight.semibold,
  },
});
