/**
 * Password reset, handed to the website.
 *
 * The app has no screen that can receive a reset link, and the website only
 * accepts a link in the browser that asked for it (its sign-in client keeps a
 * one-time code there). A link requested from inside the app could therefore
 * arrive but never be used. Asking for it in the browser is the way that ends
 * with a new password. The website also gives the same answer whether or not
 * the address has an account.
 */

import { useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../../src/components/Button";
import { WEB_BASE } from "../../src/constants/web";
import { useTheme } from "../../src/hooks/useTheme";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

const RESET_URL = `${WEB_BASE}/auth/reset-password`;

export default function ForgotPasswordScreen() {
  const { colors, spacing, fontSize, fontWeight, iconSize } = useTheme();
  const [state, setState] = useState<"idle" | "opened" | "failed">("idle");

  const openReset = async () => {
    try {
      // false means the address was refused before reaching the browser.
      setState((await openExternalUrl(RESET_URL)) ? "opened" : "failed");
    } catch {
      setState("failed");
    }
  };

  const body = {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    lineHeight: 22,
    marginBottom: spacing.md,
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top", "bottom"]}
    >
      <ScrollView contentContainerStyle={{ padding: spacing.lg }}>
        <TouchableOpacity
          style={{ width: 44, height: 44, justifyContent: "center" }}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={iconSize.lg} color={colors.text} />
        </TouchableOpacity>

        <Text
          accessibilityRole="header"
          style={{
            fontSize: fontSize.xxl,
            fontWeight: fontWeight.bold,
            color: colors.text,
            marginVertical: spacing.md,
          }}
        >
          Reset your password
        </Text>
        <Text style={body}>
          You reset your password on the Fynvita website. Enter your email
          there. If the address has an account, we email a link to choose a new
          password.
        </Text>
        <Text style={body}>
          Open the link on this device, in the same browser. Then come back
          here and sign in with the new password.
        </Text>

        <View accessibilityLiveRegion="polite">
          {state === "failed" ? (
            <Text
              accessibilityRole="alert"
              style={{ ...body, color: colors.error }}
            >
              We couldn&apos;t open your browser. Go to {RESET_URL} to reset
              your password.
            </Text>
          ) : null}
          {state === "opened" ? (
            <Text style={{ ...body, color: colors.text }}>
              We opened the reset page in your browser.
            </Text>
          ) : null}
        </View>

        <Button
          title={state === "idle" ? "Continue in browser" : "Open it again"}
          accessibilityHint="Opens the password reset page on the Fynvita website"
          onPress={() => void openReset()}
        />
        <Button
          title="Back to sign in"
          variant="ghost"
          onPress={() => router.replace("/(auth)/login")}
          style={{ marginTop: spacing.sm }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
