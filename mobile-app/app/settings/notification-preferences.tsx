/**
 * Notification preferences: GET and PUT /api/notifications/preferences.
 *
 * The server stores these choices, but no sender reads them yet: there is no
 * text provider, no device token route, and the reminder job looks elsewhere.
 * The screen says so instead of promising alerts nobody sends.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { LoadProblem } from "../../src/components/settings/LoadProblem";
import {
  notificationApi,
  type NotificationSettings,
  type NotificationTopics,
} from "../../src/services/api/user";

type Channel = "emailEnabled" | "pushEnabled" | "smsEnabled";

const CHANNELS: { key: Channel; title: string }[] = [
  { key: "emailEnabled", title: "Email" },
  { key: "pushEnabled", title: "Push" },
  { key: "smsEnabled", title: "Text message" },
];

const TOPICS: {
  key: keyof NotificationTopics;
  title: string;
  description: string;
}[] = [
  {
    key: "score_change",
    title: "Credit score changes",
    description: "Needs a score, which Fynvita can't get from the bureaus yet",
  },
  {
    key: "dispute_update",
    title: "Dispute updates",
    description: "When a dispute's status changes",
  },
  {
    key: "payment_reminder",
    title: "Payment reminders",
    description: "Before bills are due",
  },
  {
    key: "document_processed",
    title: "Documents",
    description: "When an upload finishes processing",
  },
  {
    key: "recommendation",
    title: "Recommendations",
    description: "Suggestions from your coach",
  },
  {
    key: "system",
    title: "Account and security",
    description: "Changes to your account",
  },
  {
    key: "promotion",
    title: "Product news and offers",
    description: "New features and offers",
  },
];

/** "22:00" moved by whole hours, wrapping at midnight. */
function shiftHour(time: string, by: number): string {
  const [hour, minute] = time.split(":");
  const next = (Number(hour) + by + 24) % 24;
  return `${String(next).padStart(2, "0")}:${minute ?? "00"}`;
}

/** "22:00" as "10:00 PM". */
function clock(time: string): string {
  const [hour, minute] = time.split(":");
  const h = Number(hour);
  return `${h % 12 === 0 ? 12 : h % 12}:${minute ?? "00"} ${h < 12 ? "AM" : "PM"}`;
}

function ToggleRow({
  title,
  description,
  value,
  onChange,
}: {
  title: string;
  description?: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        {description ? (
          <Text style={styles.rowDescription}>{description}</Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityRole="switch"
        accessibilityLabel={title}
        accessibilityHint={description}
        accessibilityState={{ checked: value }}
        trackColor={{
          false: theme.colors.borderDark,
          true: theme.colors.primaryDark,
        }}
      />
    </View>
  );
}

function TimeRow({
  label,
  time,
  onChange,
}: {
  label: string;
  time: string;
  onChange: (next: string) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowTitle, styles.rowText]}>{label}</Text>
      <TouchableOpacity
        style={styles.stepper}
        onPress={() => onChange(shiftHour(time, -1))}
        accessibilityRole="button"
        accessibilityLabel={`${label} one hour earlier`}
      >
        <Ionicons name="remove" size={20} color={theme.colors.text} />
      </TouchableOpacity>
      <Text style={styles.time} accessibilityLiveRegion="polite">
        {clock(time)}
      </Text>
      <TouchableOpacity
        style={styles.stepper}
        onPress={() => onChange(shiftHour(time, 1))}
        accessibilityRole="button"
        accessibilityLabel={`${label} one hour later`}
      >
        <Ionicons name="add" size={20} color={theme.colors.text} />
      </TouchableOpacity>
    </View>
  );
}

export default function NotificationPreferencesScreen() {
  const [saved, setSaved] = useState<NotificationSettings | null>(null);
  const [draft, setDraft] = useState<NotificationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<"saved" | "failed" | null>(null);
  const savingRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await notificationApi.getPreferences();
    setSaved(res.success && res.data ? res.data : null);
    setDraft(res.success && res.data ? res.data : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const change = (next: Partial<NotificationSettings>) => {
    setResult(null);
    setDraft((prev) => (prev ? { ...prev, ...next } : prev));
  };

  const save = async (next: NotificationSettings) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setResult(null);
    const res = await notificationApi.updatePreferences({
      pushEnabled: next.pushEnabled,
      emailEnabled: next.emailEnabled,
      smsEnabled: next.smsEnabled,
      channels: next.channels,
      quietHours: next.quietHours,
    });
    if (res.success && res.data) {
      setSaved(res.data);
      setDraft(res.data);
      setResult("saved");
    } else {
      setResult("failed");
    }
    savingRef.current = false;
    setSaving(false);
  };

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  if (loading) {
    return (
      <ScreenLoading
        title="Notification Preferences"
        message="Loading your notification preferences"
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Notification Preferences" />
      {!draft ? (
        <View style={styles.content}>
          <LoadProblem
            message="We couldn't load your notification preferences."
            onRetry={() => void load()}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Card style={styles.notice}>
            <Text style={styles.noticeText}>
              Notices show in the app. Fynvita does not send email, push or
              text alerts from these choices yet. We save them for when it
              does.
            </Text>
          </Card>

          <Text accessibilityRole="header" style={styles.section}>
            How to reach you
          </Text>
          <Card>
            {CHANNELS.map(({ key, title }) => (
              <ToggleRow
                key={key}
                title={title}
                value={draft[key]}
                onChange={(value) => change({ [key]: value })}
              />
            ))}
          </Card>

          <Text accessibilityRole="header" style={styles.section}>
            What to tell you about
          </Text>
          <Card>
            {TOPICS.map(({ key, title, description }) => (
              <ToggleRow
                key={key}
                title={title}
                description={description}
                value={draft.channels[key]}
                onChange={(value) =>
                  change({ channels: { ...draft.channels, [key]: value } })
                }
              />
            ))}
          </Card>

          <Text accessibilityRole="header" style={styles.section}>
            Quiet hours
          </Text>
          <Card>
            <ToggleRow
              title="Use quiet hours"
              description="A time of day to hold alerts"
              value={draft.quietHours.enabled}
              onChange={(enabled) =>
                change({ quietHours: { ...draft.quietHours, enabled } })
              }
            />
            {draft.quietHours.enabled ? (
              <>
                <TimeRow
                  label="Start"
                  time={draft.quietHours.start}
                  onChange={(start) =>
                    change({ quietHours: { ...draft.quietHours, start } })
                  }
                />
                <TimeRow
                  label="End"
                  time={draft.quietHours.end}
                  onChange={(end) =>
                    change({ quietHours: { ...draft.quietHours, end } })
                  }
                />
              </>
            ) : null}
          </Card>

          <View accessibilityLiveRegion="polite" style={styles.result}>
            {result === "saved" ? (
              <Text style={styles.resultText}>
                Notification preferences saved.
              </Text>
            ) : null}
            {result === "failed" ? (
              <Text
                accessibilityRole="alert"
                style={[styles.resultText, { color: theme.colors.error }]}
              >
                We couldn&apos;t save your preferences. Please try again.
              </Text>
            ) : null}
          </View>
          <Button
            title="Save preferences"
            loading={saving}
            disabled={!dirty}
            onPress={() => void save(draft)}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingBottom: 40 },
  notice: { backgroundColor: theme.colors.backgroundSecondary },
  noticeText: { fontSize: 14, lineHeight: 20, color: theme.colors.text },
  section: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingVertical: 6,
  },
  rowText: { flex: 1, marginRight: 12 },
  rowTitle: { fontSize: 15, fontWeight: "500", color: theme.colors.text },
  rowDescription: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  stepper: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.borderDark,
    borderRadius: 8,
  },
  time: {
    minWidth: 88,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "600",
    color: theme.colors.text,
  },
  result: { minHeight: 36, justifyContent: "center" },
  resultText: {
    fontSize: 14,
    color: theme.colors.text,
    textAlign: "center",
  },
});
