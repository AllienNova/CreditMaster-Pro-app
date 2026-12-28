/**
 * Small building blocks shared by the coach, rewards, reports, help and chat
 * screens: section states that announce themselves, headings, link rows and
 * choice chips that carry their role, name and state.
 */

import React from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../constants/theme";
import { Button } from "./Button";

export type IconName = keyof typeof Ionicons.glyphMap;

const { colors, spacing, borderRadius, fontSize, fontWeight } = theme;

export const kit = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md },
  card: {
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.card,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.md,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  heading: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  strong: {
    flexShrink: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  body: { fontSize: fontSize.md, lineHeight: 22, color: colors.text },
  muted: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  figure: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
});

const styles = StyleSheet.create({
  state: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.lg },
  centered: { textAlign: "center" },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 56,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
  },
  linkText: { flex: 1, gap: 2 },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: borderRadius.full,
  },
  chipSelected: { backgroundColor: colors.gray900, borderColor: colors.gray900 },
  chipText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.text,
  },
  chipTextSelected: { color: colors.white },
});

export function Heading({ children }: { children: string }) {
  return (
    <Text style={kit.heading} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function LoadingState({
  label,
  testID,
}: {
  label: string;
  testID?: string;
}) {
  return (
    <View
      style={styles.state}
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
    >
      <ActivityIndicator size="large" color={colors.primaryDark} />
      <Text style={[kit.muted, styles.centered]}>{label}</Text>
    </View>
  );
}

export function ErrorState({
  message,
  onRetry,
  testID,
}: {
  message: string;
  onRetry: () => void;
  testID?: string;
}) {
  return (
    <View style={styles.state} testID={testID}>
      <Text
        style={[kit.body, styles.centered]}
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
      >
        {message}
      </Text>
      <Button title="Try Again" variant="outline" onPress={onRetry} />
    </View>
  );
}

export function EmptyNote({
  title,
  message,
  actionTitle,
  onAction,
}: {
  title: string;
  message?: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.state}>
      <Text style={[kit.strong, styles.centered]}>{title}</Text>
      {message ? (
        <Text style={[kit.muted, styles.centered]}>{message}</Text>
      ) : null}
      {actionTitle && onAction ? (
        <Button title={actionTitle} onPress={onAction} />
      ) : null}
    </View>
  );
}

export function LinkRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.link}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
    >
      {icon ? (
        <Ionicons name={icon} size={24} color={colors.primaryDark} />
      ) : null}
      <View style={styles.linkText}>
        <Text style={kit.strong}>{title}</Text>
        {subtitle ? <Text style={kit.muted}>{subtitle}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
    </TouchableOpacity>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.chip, selected && styles.chipSelected]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/** A progress bar that says its value; `percent` is 0 to 100. */
export function Meter({ percent, label }: { percent: number; label: string }) {
  const now = Math.min(100, Math.max(0, Math.round(percent)));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now }}
      style={meter.track}
    >
      <View style={[meter.fill, { width: `${now}%` }]} />
    </View>
  );
}

const meter = StyleSheet.create({
  track: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: colors.gray200,
  },
  fill: { height: "100%", backgroundColor: colors.primaryDark },
});
