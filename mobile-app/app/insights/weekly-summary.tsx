/**
 * Weekly summary. Nothing on the server produces one yet, so this says so and
 * points at the screens that do have current figures.
 */

import React from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { lightTheme as theme } from "../../src/constants/theme";

const CURRENT_FIGURES = [
  { label: "Spending", href: "/insights/spending" },
  { label: "Bills", href: "/budgeting/bills" },
  { label: "Credit scores", href: "/dashboard/monitoring" },
] as const;

export default function WeeklySummaryScreen() {
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Weekly summary" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading} accessibilityRole="header">
          Weekly summaries are not available yet
        </Text>
        <Text style={styles.body}>
          You can still see your current figures on these pages.
        </Text>
        {CURRENT_FIGURES.map(({ label, href }) => (
          <TouchableOpacity
            key={href}
            accessibilityRole="link"
            style={styles.link}
            onPress={() => router.push(href)}
          >
            <Text style={styles.linkText}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg },
  heading: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  body: {
    fontSize: theme.fontSize.md,
    lineHeight: 24,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  link: {
    minHeight: 48,
    justifyContent: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  linkText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.primaryDark,
  },
});
