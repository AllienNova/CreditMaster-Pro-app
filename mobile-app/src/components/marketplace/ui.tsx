/**
 * Building blocks for the marketplace and recommendations screens.
 *
 * Each screen renders <ScreenHeader> itself, so its title and its way back are
 * there while a list is loading and when it has failed.
 */
import React, { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../constants/theme";
import { openExternalUrl } from "../../utils/openExternalUrl";

export type IconName = keyof typeof Ionicons.glyphMap;

/** The page: a fixed header with the scrolling content under it. */
export function Page({
  header,
  children,
}: {
  header: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      {header}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Heading({ children }: { children: React.ReactNode }) {
  return (
    <Text style={styles.heading} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Body({ children }: { children: React.ReactNode }) {
  return <Text style={styles.body}>{children}</Text>;
}

/** A bordered block with an optional heading. */
export function Panel({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.panel}>
      {title ? <Heading>{title}</Heading> : null}
      {children}
    </View>
  );
}

/** A named point inside a panel. */
export function Point({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.point}>
      <Text style={styles.pointTitle}>{title}</Text>
      <Body>{children}</Body>
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View
      style={styles.loading}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
    >
      <ActivityIndicator size="large" color={theme.colors.primaryDark} />
      <Text style={styles.loadingText}>{label}</Text>
    </View>
  );
}

/** A problem, marked by an icon and words as well as by colour. */
export function Problem({ children }: { children: string }) {
  return (
    <View
      style={styles.problem}
      accessible
      accessibilityRole="alert"
      accessibilityLabel={children}
      accessibilityLiveRegion="assertive"
    >
      <Ionicons name="alert-circle" size={20} color={theme.colors.error} />
      <Text style={styles.problemText}>{children}</Text>
    </View>
  );
}

export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.panel}>
      <Problem>{message}</Problem>
      <Action label="Try again" icon="refresh" onPress={onRetry} />
    </View>
  );
}

export function Action({
  label,
  accessibilityLabel,
  icon,
  onPress,
  disabled = false,
  busy = false,
  quiet = false,
  role = "button",
}: {
  label: string;
  /** Only when the visible label is not enough by itself. */
  accessibilityLabel?: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  /** An outlined button, for anything but the main action. */
  quiet?: boolean;
  role?: "button" | "link";
}) {
  const off = disabled || busy;
  return (
    <TouchableOpacity
      style={[styles.action, quiet && styles.actionQuiet, off && styles.off]}
      onPress={onPress}
      disabled={off}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy }}
    >
      {icon ? (
        <Ionicons name={icon} size={18} color={theme.colors.text} />
      ) : null}
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

/** A button that opens another screen in the app. */
export function GoTo({
  label,
  href,
  quiet,
}: {
  label: string;
  href: Href;
  quiet?: boolean;
}) {
  return (
    <Action
      label={label}
      quiet={quiet}
      role="link"
      onPress={() => router.push(href)}
    />
  );
}

/** A list row that opens another screen. */
export function LinkRow({
  icon,
  title,
  subtitle,
  href,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  href: Href;
}) {
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={() => router.push(href)}
      accessibilityRole="link"
      accessibilityLabel={`${title}. ${subtitle}`}
    >
      <Ionicons name={icon} size={24} color={theme.colors.primaryDark} />
      <View style={styles.rowText}>
        <Text style={styles.pointTitle}>{title}</Text>
        <Text style={styles.rowSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons
        name="chevron-forward"
        size={20}
        color={theme.colors.textSecondary}
      />
    </TouchableOpacity>
  );
}

/** Opens a web page in the phone's browser, and says so if it could not. */
export function WebLink({
  url,
  label,
  accessibilityLabel,
}: {
  url: string;
  label: string;
  accessibilityLabel?: string;
}) {
  const [failed, setFailed] = useState(false);

  const open = async () => {
    setFailed(false);
    try {
      setFailed(!(await openExternalUrl(url)));
    } catch {
      setFailed(true);
    }
  };

  return (
    <View>
      <Action
        label={label}
        accessibilityLabel={`${accessibilityLabel ?? label}. Opens your browser.`}
        icon="open-outline"
        role="link"
        quiet
        onPress={open}
      />
      {failed ? <Problem>We could not open that page.</Problem> : null}
    </View>
  );
}

/** Only secure addresses are opened, so only those get a button. */
export function SellerLink({
  name,
  website,
}: {
  name: string;
  website: string | null;
}) {
  if (!website || !/^https:\/\//i.test(website)) {
    return <Body>No website is listed for {name}.</Body>;
  }
  return (
    <WebLink
      url={website}
      label="Visit their site"
      accessibilityLabel={`Visit the ${name} site`}
    />
  );
}

/** One labelled figure. Read out as a single phrase. */
export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={styles.fact}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

/** Filter chips. The chosen one carries a tick as well as a colour. */
export function Chips<T extends string>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: { id: T; label: string }[];
  selected: T;
  onSelect: (id: T) => void;
}) {
  return (
    <View
      style={styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map((option) => {
        const on = option.id === selected;
        return (
          <TouchableOpacity
            key={option.id}
            testID={`category-chip-${option.id}`}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => onSelect(option.id)}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: on, checked: on }}
          >
            {on ? (
              <Ionicons name="checkmark" size={16} color={theme.colors.text} />
            ) : null}
            <Text style={styles.chipText}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background },
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.md,
  },
  heading: { fontSize: 18, fontWeight: "700", color: theme.colors.text },
  body: { fontSize: 15, lineHeight: 22, color: theme.colors.text },
  panel: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  point: { gap: theme.spacing.xs },
  pointTitle: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  loading: {
    alignItems: "center",
    paddingVertical: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  loadingText: { fontSize: 15, color: theme.colors.textSecondary },
  problem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
  },
  problemText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    color: theme.colors.text,
  },
  action: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.primaryDark,
    // Dark text on the brand green passes contrast. White on it does not.
    backgroundColor: theme.colors.primary,
  },
  actionQuiet: { backgroundColor: theme.colors.background },
  off: { opacity: 0.6 },
  actionText: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
    color: theme.colors.text,
  },
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  rowText: { flex: 1 },
  rowSubtitle: { fontSize: 14, color: theme.colors.textSecondary },
  fact: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: theme.spacing.md,
  },
  factLabel: { flexShrink: 1, fontSize: 15, color: theme.colors.textSecondary },
  factValue: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "600",
    textAlign: "right",
    color: theme.colors.text,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  chip: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.textSecondary,
  },
  chipOn: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primaryDark,
  },
  chipText: { fontSize: 15, color: theme.colors.text },
});
