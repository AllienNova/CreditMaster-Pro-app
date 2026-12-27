import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useAuthStore } from "../src/store/authStore";
import { ErrorBoundary } from "../src/components/ErrorBoundary";
import { BiometricGate } from "../src/components/BiometricGate";
import { Button } from "../src/components/Button";
import { useTheme } from "../src/hooks/useTheme";
import { isPublicRoute } from "../src/navigation/route-access";

// Prevent splash screen from auto-hiding
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { colors, fontWeight, isDark } = useTheme();
  const { initialize, abandonSavedSession, sessionCheck, isAuthenticated, isLoading } =
    useAuthStore();

  useEffect(() => {
    const init = async () => {
      await initialize();
      await SplashScreen.hideAsync();
    };
    init();
  }, [initialize]);

  const segments = useSegments();
  const router = useRouter();

  // Auth route guard (Finding 1): redirect unauthenticated users away from
  // protected routes so deep links cannot reach authenticated screens without
  // a session. Which routes are public is decided by isPublicRoute, which is
  // unit-tested — see src/navigation/route-access.ts.
  useEffect(() => {
    if (sessionCheck !== "ready") return;
    if (!isAuthenticated && !isPublicRoute(segments)) {
      router.replace("/(auth)/login");
    }
  }, [isAuthenticated, sessionCheck, segments, router]);

  // Nothing is drawn until the launch knows whether a session was saved (the
  // splash is still up), and from then on the navigator is never unmounted.
  // Gating on isLoading unmounted it during every sign-in, sign-up and code:
  // the form lost what was typed, and login.tsx then navigated before the
  // navigator was back, which expo-router refuses, so no sign-in ever left
  // the login screen.
  if (sessionCheck === "checking") {
    return null;
  }
  // Not "signed out": the saved session may be fine. Sending a deep link to
  // sign-in on a network blip treated a session nobody could read as gone.
  if (sessionCheck === "failed") {
    return (
      <SessionCheckFailed
        busy={isLoading}
        onRetry={() => void initialize()}
        onSignIn={() => void abandonSavedSession()}
      />
    );
  }

  // The redirect above runs after this render is drawn, so on its own it let
  // a sign-out draw the protected screen it was leaving, account data and
  // all. This covers it in the same render that sees the session gone.
  const signedOutOnProtectedRoute = !isAuthenticated && !isPublicRoute(segments);

  const headerOptions = {
    headerStyle: { backgroundColor: colors.surface },
    headerTintColor: colors.text,
    headerTitleStyle: { fontWeight: fontWeight.semibold },
  };

  return (
    <ErrorBoundary>
      <BiometricGate>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false }}>
        {/* Auth Screens */}
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />

        {/* Main Tab Navigation */}
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />

        {/* Onboarding Flow */}
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />

        {/* Credit Score Screens */}
        <Stack.Screen name="credit" options={{ headerShown: false }} />

        {/* Credit Monitoring Screens */}
        <Stack.Screen name="monitoring" options={{ headerShown: false }} />

        {/* Credit Builder Screens */}
        <Stack.Screen name="credit-builder" options={{ headerShown: false }} />

        {/* Dispute Screens — nested navigator; children (`[id]`, `create`,
            `wizard`, etc.) are owned by app/dispute/_layout.tsx */}
        <Stack.Screen name="dispute" options={{ headerShown: false }} />

        {/* Document Screens */}
        <Stack.Screen
          name="document/[id]"
          options={{
            headerShown: true,
            title: "Document Details",
            ...headerOptions,
          }}
        />

        {/* Financial Screens */}
        <Stack.Screen name="financial" options={{ headerShown: false }} />

        {/* Identity Protection Screens */}
        <Stack.Screen name="identity" options={{ headerShown: false }} />

        {/* Recommendations Screens */}
        <Stack.Screen name="recommendations" options={{ headerShown: false }} />

        {/* Marketplace Screens */}
        <Stack.Screen name="marketplace" options={{ headerShown: false }} />

        {/* Settings Screens */}
        <Stack.Screen name="settings" options={{ headerShown: false }} />

        {/* Analytics Screens */}
        <Stack.Screen name="analytics" options={{ headerShown: false }} />

        {/* Trading Screens */}
        <Stack.Screen name="trading" options={{ headerShown: false }} />

        {/* Investment Stack Screens */}
        <Stack.Screen name="investments" options={{ headerShown: false }} />

        {/* Coach Screens */}
        <Stack.Screen name="coach" options={{ headerShown: false }} />

        {/* Dashboard Screens */}
        <Stack.Screen name="dashboard" options={{ headerShown: false }} />

        {/* Financial Intelligence Screens */}
        <Stack.Screen
          name="financial-intelligence"
          options={{ headerShown: false }}
        />

        {/* Help & Support Screens */}
        <Stack.Screen name="help" options={{ headerShown: false }} />

        {/* Web Handoff Screen */}
        <Stack.Screen name="handoff" options={{ headerShown: false }} />

        {/* Admin Screens */}
        <Stack.Screen name="admin" options={{ headerShown: false }} />

        {/* Billing Screens */}
        <Stack.Screen name="billing" options={{ headerShown: false }} />

        {/* Credit Repair Screens */}
        <Stack.Screen name="credit-repair" options={{ headerShown: false }} />

        {/* Documents Hub */}
        <Stack.Screen name="documents" options={{ headerShown: false }} />

        {/* Insights Screens */}
        <Stack.Screen name="insights" options={{ headerShown: false }} />

        {/* Rewards Screens */}
        <Stack.Screen name="rewards" options={{ headerShown: false }} />

        {/* Student Loans Screens */}
        <Stack.Screen name="student-loans" options={{ headerShown: false }} />

        {/* Tax Screens */}
        <Stack.Screen name="tax" options={{ headerShown: false }} />

        {/* Utility Screens */}
        <Stack.Screen
          name="notifications/index"
          options={{
            headerShown: true,
            title: "Notifications",
            ...headerOptions,
          }}
        />
        <Stack.Screen
          name="search/index"
          options={{ headerShown: true, title: "Search", ...headerOptions }}
        />
        <Stack.Screen
          name="chat/index"
          options={{
            headerShown: true,
            title: "AI Assistant",
            ...headerOptions,
          }}
        />
        <Stack.Screen
          name="activity/index"
          options={{ headerShown: true, title: "Activity", ...headerOptions }}
        />
      </Stack>
      {signedOutOnProtectedRoute && (
        <View
          testID="signed-out-cover"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
        />
      )}
      </BiometricGate>
    </ErrorBoundary>
  );
}

interface SessionCheckFailedProps {
  busy: boolean;
  onRetry: () => void;
  onSignIn: () => void;
}

/**
 * The launch could not tell whether the saved session is good: offer to look
 * again, or to sign in afresh when it can never be read.
 */
function SessionCheckFailed({ busy, onRetry, onSignIn }: SessionCheckFailedProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.failed, { backgroundColor: colors.background }]}>
      <Text style={[styles.failedTitle, { color: colors.text }]} accessibilityRole="header">
        Can't reach Fynvita
      </Text>
      <Text style={[styles.failedBody, { color: colors.textSecondary }]}>
        We couldn't check your sign-in. Check your connection and try again.
      </Text>
      <Button
        title={busy ? "Checking…" : "Try again"}
        onPress={onRetry}
        disabled={busy}
        style={styles.failedButton}
      />
      <Button
        title="Sign in again"
        variant="ghost"
        onPress={onSignIn}
        disabled={busy}
        style={styles.failedButton}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  failed: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  failedTitle: { fontSize: 22, fontWeight: "700" },
  failedBody: { fontSize: 16, marginTop: 8, marginBottom: 24, textAlign: "center" },
  failedButton: { alignSelf: "stretch" },
});
