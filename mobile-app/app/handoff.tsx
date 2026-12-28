/**
 * Opens fynvita://continue?route=... links from the web QR code.
 *
 * Only routes on the allowlist open. Anything else goes to the dashboard, and
 * the screen says that is what happened.
 */

import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { kit } from "../src/components/ScreenKit";
import { lightTheme as theme } from "../src/constants/theme";
import { isAllowedHandoffRoute } from "../src/navigation/handoff-routes";

const DASHBOARD = "/(tabs)";
/** Long enough to read the message before the screen changes. */
const PAUSE_MS = 900;

/** The decoded route when it may be opened, or null. */
function allowedRoute(raw: string | string[] | undefined): string | null {
  if (typeof raw !== "string") return null;
  try {
    const decoded = decodeURIComponent(raw);
    return isAllowedHandoffRoute(decoded) ? decoded : null;
  } catch {
    return null; // a malformed %-sequence
  }
}

export default function HandoffScreen() {
  const router = useRouter();
  const { route: raw } = useLocalSearchParams<{ route?: string }>();
  const route = allowedRoute(raw);

  useEffect(() => {
    const timer = setTimeout(
      () => router.replace((route ?? DASHBOARD) as Href),
      PAUSE_MS,
    );
    return () => clearTimeout(timer);
  }, [route, router]);

  return (
    <SafeAreaView style={kit.screen} edges={["top", "bottom"]}>
      <View style={styles.content} accessibilityLiveRegion="polite">
        <Text style={kit.figure} accessibilityRole="header">
          {route ? "Continuing from web" : "That link did not work"}
        </Text>
        <Text style={kit.body}>
          {route
            ? "Opening the page you had on the web."
            : "Opening your dashboard instead."}
        </Text>
        <ActivityIndicator
          color={theme.colors.primaryDark}
          accessibilityLabel="Opening"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing.md,
    padding: theme.spacing.xl,
  },
});
