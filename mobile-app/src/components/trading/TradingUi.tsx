/**
 * The few pieces every trading screen is built from: its loading, error and
 * empty states, a card, a labelled figure, a button, a choice chip and a
 * notice. Accessibility lives here once: roles, names, states, 44pt targets,
 * and text dark enough to read. A figure's meaning is always in its words and
 * its sign; colour only repeats it.
 */

import React from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../../constants/theme";

type IconName = keyof typeof Ionicons.glyphMap;

export function LoadingState({ label }: { label: string }) {
  return (
    <View
      style={ui.centered}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
    >
      <ActivityIndicator size="large" color={theme.colors.primary} />
      <Text style={ui.body}>{label}</Text>
    </View>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={ui.centered}>
      <View
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        accessibilityLabel={`${title}. ${message}`}
        style={ui.centeredText}
      >
        <Ionicons name="alert-circle-outline" size={40} color={theme.colors.error} />
        <Text style={ui.stateTitle}>{title}</Text>
        <Text style={ui.stateBody}>{message}</Text>
      </View>
      {onRetry ? <ActionButton label="Try again" onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={ui.centered}>
      <Text style={ui.stateTitle}>{title}</Text>
      <Text style={ui.stateBody}>{message}</Text>
      {actionLabel && onAction ? (
        <ActionButton label={actionLabel} onPress={onAction} />
      ) : null}
    </View>
  );
}

/** Something the reader should know. `alert` interrupts a screen reader. */
export function Notice({
  children,
  alert = false,
  onRetry,
}: {
  children: string;
  alert?: boolean;
  onRetry?: () => void;
}) {
  return (
    <View style={[ui.notice, alert && ui.noticeAlert]}>
      <Text
        style={ui.noticeText}
        accessibilityRole={alert ? "alert" : undefined}
        accessibilityLiveRegion={alert ? "assertive" : "polite"}
      >
        {children}
      </Text>
      {onRetry ? <ActionButton label="Try again" onPress={onRetry} variant="plain" /> : null}
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  accessibilityLabel,
  icon,
  variant = "primary",
  disabled = false,
  busy = false,
  expanded,
  style,
}: {
  label: string;
  onPress: () => void;
  /** Say more than the visible label, e.g. which row this button acts on. */
  accessibilityLabel?: string;
  icon?: IconName;
  variant?: "primary" | "plain" | "danger";
  disabled?: boolean;
  busy?: boolean;
  expanded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || busy;
  const color = variant === "danger" ? theme.colors.white : theme.colors.text;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy, ...(expanded === undefined ? {} : { expanded }) }}
      disabled={off}
      onPress={onPress}
      style={[ui.button, BUTTON_STYLES[variant], off && ui.off, style]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={color} />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={color} />
      ) : null}
      <Text style={[ui.buttonText, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** One choice of several. The tick says it is chosen without relying on colour. */
export function ChoiceChip({
  label,
  accessibilityLabel,
  selected,
  onPress,
  role = "button",
}: {
  label: string;
  accessibilityLabel?: string;
  selected: boolean;
  onPress: () => void;
  /** "switch" for an on/off choice that stands alone. */
  role?: "button" | "switch";
}) {
  return (
    <TouchableOpacity
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={role === "switch" ? { checked: selected } : { selected }}
      onPress={onPress}
      style={[ui.chip, selected && ui.chipSelected]}
    >
      {selected ? <Ionicons name="checkmark" size={14} color={theme.colors.text} /> : null}
      <Text style={[ui.chipText, selected && ui.chipTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Card({
  title,
  children,
  style,
}: {
  title?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[ui.card, style]}>
      {title ? <SectionTitle>{title}</SectionTitle> : null}
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={ui.sectionTitle}>
      {children}
    </Text>
  );
}

/** A label and its figure, read out as one. */
export function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={ui.figure}>
      <Text style={ui.figureLabel}>{label}</Text>
      <Text style={ui.figureValue}>{value}</Text>
    </View>
  );
}

/** A word in a tinted pill. The word carries the meaning; the tint repeats it. */
export function Badge({ label, tint = theme.colors.gray400 }: { label: string; tint?: string }) {
  return (
    <View style={[ui.badge, { borderColor: tint, backgroundColor: `${tint}20` }]}>
      <Text style={ui.badgeText}>{label}</Text>
    </View>
  );
}

export function sideTint(side: string): string {
  return side === "long" ? theme.colors.success : theme.colors.error;
}

const TARGET = 44;

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.backgroundSecondary },
  content: { padding: theme.spacing.md, paddingBottom: theme.spacing.xxl, gap: theme.spacing.md },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: theme.spacing.sm },
  spread: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing.sm,
  },
  grow: { flex: 1 },
  title: { fontSize: theme.fontSize.xl, fontWeight: "700", color: theme.colors.text },
  subtitle: { fontSize: theme.fontSize.md, fontWeight: "600", color: theme.colors.text },
  body: { fontSize: theme.fontSize.sm, lineHeight: 20, color: theme.colors.text },
  small: { fontSize: theme.fontSize.xs, lineHeight: 18, color: theme.colors.gray600 },
  big: { fontSize: theme.fontSize.xxl, fontWeight: "700", color: theme.colors.text },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  centeredText: { alignItems: "center", gap: theme.spacing.sm },
  stateTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: "600",
    color: theme.colors.text,
    textAlign: "center",
  },
  stateBody: {
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    color: theme.colors.gray600,
    textAlign: "center",
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  sectionTitle: { fontSize: theme.fontSize.lg, fontWeight: "600", color: theme.colors.text },
  figure: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  figureLabel: { flexShrink: 1, fontSize: theme.fontSize.sm, color: theme.colors.gray600 },
  figureValue: {
    flexShrink: 1,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
    color: theme.colors.text,
    textAlign: "right",
  },
  badge: {
    borderWidth: 1,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
  },
  badgeText: { fontSize: theme.fontSize.xs, fontWeight: "600", color: theme.colors.text },
  notice: {
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.info,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  noticeAlert: { borderLeftColor: theme.colors.error },
  noticeText: { fontSize: theme.fontSize.sm, lineHeight: 20, color: theme.colors.text },
  button: {
    minHeight: TARGET,
    minWidth: TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
  },
  buttonPrimary: { backgroundColor: theme.colors.primary },
  buttonPlain: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.gray500,
  },
  buttonDanger: { backgroundColor: theme.colors.gray900 },
  buttonText: { fontSize: theme.fontSize.sm, fontWeight: "600" },
  off: { opacity: 0.5 },
  chip: {
    minHeight: TARGET,
    minWidth: TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.gray500,
    backgroundColor: theme.colors.surface,
  },
  chipSelected: { backgroundColor: theme.colors.primaryLight, borderColor: theme.colors.text },
  chipText: { fontSize: theme.fontSize.sm, color: theme.colors.text },
  chipTextSelected: { fontWeight: "700" },
  input: {
    minHeight: TARGET,
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.gray500,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
    backgroundColor: theme.colors.surface,
  },
});

const BUTTON_STYLES = {
  primary: ui.buttonPrimary,
  plain: ui.buttonPlain,
  danger: ui.buttonDanger,
} as const;
