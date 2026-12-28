/**
 * Where each platform setting is controlled. Same content as the web page.
 *
 * This screen, /admin/config and /admin/features used to offer switches,
 * "Rotate API Keys", "Invalidate All Sessions" and "Purge Deleted Users".
 * None of them did anything (SF-26).
 */

import React from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card } from "../../src/components/Card";
import { lightTheme as theme } from "../../src/constants/theme";

const SETTINGS = [
  { name: "Maintenance mode", where: "Not built. There is no switch that closes the site to members." },
  { name: "New sign-ups", where: "Set in the Supabase project, under Authentication." },
  { name: "Feature flags", where: "Stored in the feature_flags database table. There is no screen for editing them yet." },
  { name: "Plans, prices and AI credits", where: "Defined in the code. A change needs a release." },
  { name: "Stripe test or live mode", where: "Follows the Stripe key in the server environment." },
  { name: "Rate limits", where: "Defined in the code. A change needs a release." },
] as const;

export default function AdminSettingsScreen() {
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.title} accessibilityRole="header">
          Admin settings
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.body}>
          Platform settings cannot be changed from the admin area yet. This is where each one is
          controlled today.
        </Text>
        {SETTINGS.map(({ name, where }) => (
          <Card key={name} style={styles.card}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.body}>{where}</Text>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.sm,
  },
  backButton: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
  },
  title: { flex: 1, fontSize: 20, fontWeight: "700", color: theme.colors.text },
  content: { padding: theme.spacing.lg, gap: theme.spacing.md },
  card: { gap: 4 },
  name: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  body: { fontSize: 14, lineHeight: 20, color: theme.colors.textSecondary },
});
