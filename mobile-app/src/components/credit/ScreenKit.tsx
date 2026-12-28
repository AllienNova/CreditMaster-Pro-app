/**
 * Shared parts for the credit, dispute and loan screens: one accessible
 * header, one set of loading, empty and error panels, one labelled field.
 */

import React from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../constants/theme";
import { openExternalUrl } from "../../utils/openExternalUrl";
import { Button } from "../Button";
import { Card } from "../Card";

export const MIN_TARGET = 44;

type IconName = keyof typeof Ionicons.glyphMap;

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export const formatDollars = (amount: number): string =>
  `$${Math.round(amount).toLocaleString("en-US")}`;

export const formatPercent = (value: number): string =>
  `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;

/** A number the person typed, or null when it is blank or not a number. */
export function parseAmount(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * "" when there is no usable date, so nothing prints "Invalid Date". A bare
 * YYYY-MM-DD is a calendar day: reading it as UTC would show the day before
 * to anyone west of Greenwich.
 */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const day = DATE_ONLY.exec(value);
  const date = day
    ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const BUREAU_NAMES: Record<string, string> = {
  experian: "Experian",
  equifax: "Equifax",
  transunion: "TransUnion",
};

export const bureauName = (bureau: string): string =>
  BUREAU_NAMES[bureau.toLowerCase()] ?? bureau;

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------

interface ScreenHeaderProps {
  title: string;
  /** An IconButton, when the screen has one trailing action. */
  right?: React.ReactNode;
  onBack?: () => void;
  /** Only for a tab root, which has nowhere to go back to. */
  hideBack?: boolean;
}

export function ScreenHeader({
  title,
  right,
  onBack,
  hideBack = false,
}: ScreenHeaderProps) {
  return (
    <View style={styles.header}>
      {hideBack ? null : (
        <IconButton
          icon="arrow-back"
          label="Go back"
          onPress={onBack ?? (() => router.back())}
        />
      )}
      <Text
        accessibilityRole="header"
        style={[styles.headerTitle, hideBack && styles.headerTitleRoot]}
      >
        {title}
      </Text>
      {right ?? (hideBack ? null : <View style={styles.headerSpacer} />)}
    </View>
  );
}

interface ScreenProps {
  header: React.ReactNode;
  children: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}

export function Screen({
  header,
  children,
  refreshing = false,
  onRefresh,
}: ScreenProps) {
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {header}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

/** A titled card. The title is a heading, so a screen reader can jump to it. */
export function Section({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <Card style={styles.section}>
      {title ? (
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </Text>
      ) : null}
      {children}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

export function Body({ children }: { children: React.ReactNode }) {
  return <Text style={styles.body}>{children}</Text>;
}

export function Note({ children }: { children: React.ReactNode }) {
  return <Text style={styles.note}>{children}</Text>;
}

/** The answer a calculator gives. Announced when it changes. */
export function Result({ children }: { children: React.ReactNode }) {
  return (
    <Text accessibilityLiveRegion="polite" style={styles.result}>
      {children}
    </Text>
  );
}

export function BulletList({ items }: { items: readonly string[] }) {
  return (
    <View>
      {items.map((item) => (
        <View key={item} style={styles.bulletRow}>
          <Text
            style={styles.bullet}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {"\u2022"}
          </Text>
          <Text style={styles.bulletText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

/** A label and its value, read out as one item. */
export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={styles.fact}
    >
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.iconButton}
    >
      <Ionicons name={icon} size={24} color={theme.colors.text} />
    </TouchableOpacity>
  );
}

/** A full-width row that opens something. */
export function LinkRow({
  title,
  detail,
  meta,
  icon,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  detail?: string;
  /** A short fact on the right, such as a balance or a status word. */
  meta?: string;
  icon?: IconName;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const spoken = [title, meta, detail].filter(Boolean).join(". ");
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? spoken}
      onPress={onPress}
      style={styles.linkRow}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={22}
          color={theme.colors.primaryDark}
          style={styles.linkIcon}
        />
      ) : null}
      <View style={styles.linkText}>
        <Text style={styles.linkTitle}>{title}</Text>
        {detail ? <Text style={styles.linkDetail}>{detail}</Text> : null}
      </View>
      {meta ? <Text style={styles.linkMeta}>{meta}</Text> : null}
      <Ionicons
        name="chevron-forward"
        size={18}
        color={theme.colors.textSecondary}
      />
    </TouchableOpacity>
  );
}

/** One choice from a few. The chosen one carries a tick, not just a colour. */
export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.choices}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <TouchableOpacity
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => onChange(option.value)}
              style={[styles.choice, selected && styles.choiceSelected]}
            >
              {selected ? (
                <Ionicons
                  name="checkmark"
                  size={16}
                  color={theme.colors.text}
                  style={styles.choiceTick}
                />
              ) : null}
              <Text style={styles.choiceText}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/** One thing that is on or off. The tick shows the state, not only a colour. */
export function CheckRow({
  label,
  detail,
  checked,
  onToggle,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="checkbox"
      accessibilityLabel={detail ? `${label}. ${detail}` : label}
      accessibilityState={{ checked }}
      onPress={onToggle}
      style={styles.linkRow}
    >
      <Ionicons
        name={checked ? "checkbox" : "square-outline"}
        size={24}
        color={theme.colors.text}
        style={styles.linkIcon}
      />
      <View style={styles.linkText}>
        <Text style={styles.linkTitle}>{label}</Text>
        {detail ? <Text style={styles.linkDetail}>{detail}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

/** A setting. A switch announces "on" or "off" by itself. */
export function SwitchRow({
  label,
  detail,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.linkRow}>
      <View style={styles.linkText}>
        <Text style={styles.linkTitle}>{label}</Text>
        {detail ? <Text style={styles.linkDetail}>{detail}</Text> : null}
      </View>
      <Switch
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityHint={detail}
        accessibilityState={{ checked: value, disabled }}
        disabled={disabled}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: theme.colors.primaryDark }}
      />
    </View>
  );
}

/** Opens a page outside the app, and says so. */
export function ExternalLink({ title, url }: { title: string; url: string }) {
  return (
    <TouchableOpacity
      accessibilityRole="link"
      accessibilityLabel={title}
      accessibilityHint="Opens outside the app"
      onPress={() => void openExternalUrl(url)}
      style={styles.linkRow}
    >
      <Text style={[styles.linkTitle, styles.linkText]}>{title}</Text>
      <Ionicons
        name="open-outline"
        size={18}
        color={theme.colors.textSecondary}
      />
    </TouchableOpacity>
  );
}

export function Field({
  label,
  hint,
  error,
  multiline,
  ...input
}: {
  label: string;
  hint?: string;
  error?: string | null;
} & Omit<TextInputProps, "style" | "accessibilityLabel">) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={theme.colors.textSecondary}
        multiline={multiline}
        style={[
          styles.input,
          multiline && styles.inputMultiline,
          error ? styles.inputError : null,
        ]}
        {...input}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.fieldError}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function NumberField(props: {
  label: string;
  hint?: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  return <Field keyboardType="decimal-pad" placeholder="0" {...props} />;
}

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------

export function LoadingPanel({ message }: { message: string }) {
  return (
    <Section>
      <Text
        accessibilityRole="progressbar"
        accessibilityLiveRegion="polite"
        accessibilityState={{ busy: true }}
        style={styles.panelText}
      >
        {message}
      </Text>
    </Section>
  );
}

/** Nothing here, said plainly, with the next step when there is one. */
export function EmptyPanel({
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
    <Section title={title}>
      <Text style={styles.body}>{message}</Text>
      {actionLabel && onAction ? (
        <Button title={actionLabel} onPress={onAction} style={styles.action} />
      ) : null}
    </Section>
  );
}

/** A failed read. Never stands in for "you have none". */
export function ErrorPanel({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Section>
      <View accessibilityRole="alert" style={styles.errorRow}>
        <Ionicons
          name="alert-circle-outline"
          size={20}
          color={theme.colors.text}
        />
        <Text style={styles.errorText}>{message}</Text>
      </View>
      {onRetry ? (
        <Button
          title="Try again"
          variant="outline"
          onPress={onRetry}
          style={styles.action}
        />
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.backgroundSecondary },
  content: {
    padding: theme.spacing.md,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.md,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
  },
  headerTitle: {
    flex: 1,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    textAlign: "center",
  },
  headerTitleRoot: {
    fontSize: theme.fontSize.xxl,
    textAlign: "left",
    paddingHorizontal: theme.spacing.sm,
  },
  headerSpacer: { width: MIN_TARGET },
  iconButton: {
    width: MIN_TARGET,
    height: MIN_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { gap: theme.spacing.sm },
  sectionTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
  body: {
    fontSize: theme.fontSize.md,
    lineHeight: 24,
    color: theme.colors.text,
  },
  note: {
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    color: theme.colors.gray600,
  },
  result: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    lineHeight: 26,
    color: theme.colors.text,
  },
  bulletRow: { flexDirection: "row", paddingVertical: theme.spacing.xs },
  bullet: { width: 18, fontSize: theme.fontSize.md, color: theme.colors.text },
  bulletText: {
    flex: 1,
    fontSize: theme.fontSize.md,
    lineHeight: 22,
    color: theme.colors.text,
  },
  fact: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  factLabel: {
    flexShrink: 1,
    fontSize: theme.fontSize.md,
    color: theme.colors.gray600,
  },
  factValue: {
    flexShrink: 1,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    textAlign: "right",
  },
  linkRow: {
    minHeight: MIN_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
  },
  linkIcon: { width: 26 },
  linkText: { flex: 1 },
  linkTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.text,
  },
  linkDetail: {
    marginTop: 2,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    color: theme.colors.gray600,
  },
  linkMeta: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  choice: {
    minHeight: MIN_TARGET,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.gray400,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
  },
  choiceSelected: { borderWidth: 2, borderColor: theme.colors.primaryDark },
  choiceTick: { marginRight: theme.spacing.xs },
  choiceText: { fontSize: theme.fontSize.md, color: theme.colors.text },
  field: { gap: theme.spacing.xs },
  fieldLabel: {
    marginBottom: theme.spacing.xs,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.text,
  },
  input: {
    minHeight: MIN_TARGET,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray500,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
  },
  inputMultiline: { minHeight: 120, textAlignVertical: "top" },
  inputError: { borderWidth: 2, borderColor: theme.colors.error },
  fieldHint: { fontSize: theme.fontSize.sm, color: theme.colors.gray600 },
  fieldError: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.text,
  },
  panelText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray600,
    textAlign: "center",
    paddingVertical: theme.spacing.md,
  },
  errorRow: { flexDirection: "row", gap: theme.spacing.sm },
  errorText: {
    flex: 1,
    fontSize: theme.fontSize.md,
    lineHeight: 22,
    color: theme.colors.text,
  },
  action: { marginTop: theme.spacing.sm },
});
