/**
 * Where to find each set of figures. Nothing in the app creates or stores a
 * report file, so none is listed.
 */

import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { lightTheme as theme } from "../../src/constants/theme";

const VIEWS: { title: string; detail: string; href: Href }[] = [
  {
    title: "Spending",
    detail: "What you spent, by category",
    href: "/financial/spending",
  },
  {
    title: "Income",
    detail: "Your recorded income sources",
    href: "/financial/income",
  },
  {
    title: "Cash flow",
    detail: "Income compared with spending",
    href: "/financial/cash-flow",
  },
  {
    title: "Net worth",
    detail: "What you own and what you owe",
    href: "/financial/net-worth",
  },
  {
    title: "Budgets",
    detail: "Your limits and what is left",
    href: "/budgeting",
  },
];

export default function ReportsScreen() {
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Reports" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.note}>
          You cannot download a report in the app yet. These screens show your
          figures.
        </Text>
        {VIEWS.map((view) => (
          <TouchableOpacity
            key={view.title}
            accessibilityRole="link"
            accessibilityLabel={`${view.title}. ${view.detail}`}
            onPress={() => router.push(view.href)}
            style={styles.row}
          >
            <View style={styles.rowText}>
              <Text style={styles.title}>{view.title}</Text>
              <Text style={styles.detail}>{view.detail}</Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={theme.colors.textSecondary}
            />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingTop: 0 },
  note: {
    fontSize: 14,
    lineHeight: 21,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  row: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  rowText: { flex: 1 },
  title: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
  detail: { fontSize: 13, color: theme.colors.textSecondary },
});
