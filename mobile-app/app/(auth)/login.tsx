import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import { Link, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../../src/store/authStore";
import { useTheme } from "../../src/hooks/useTheme";

export default function LoginScreen() {
  const { colors, spacing, borderRadius, fontSize, fontWeight, withOpacity } =
    useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const { login, isLoading, error, clearError, mfaPending, verifyMfa, cancelMfa } =
    useAuthStore();
  const [mfaCode, setMfaCode] = useState("");

  const handleLogin = async () => {
    if (!email || !password) {
      setFormError("Please enter your email and password.");
      return;
    }
    setFormError(null);
    clearError();
    const success = await login(email, password);
    if (success) {
      // Back through the root, which owns the signed-in/onboarded decision.
      // Jumping straight to the tabs skipped the setup wizard for anyone who
      // had abandoned it, and put a third copy of this branch in the app.
      router.replace("/");
    }
  };

  const handleVerifyMfa = async () => {
    if (mfaCode.length !== 6) return;
    clearError();
    const ok = await verifyMfa(mfaCode);
    if (ok) {
      router.replace("/");
    } else {
      setMfaCode("");
    }
  };

  // Second step for accounts with an authenticator app. Without it the
  // session stayed at aal1 and every API call answered 403 mfa_required.
  if (mfaPending) {
    return (
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.background, padding: spacing.lg }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={{ marginTop: 80, gap: spacing.md }}>
          <Text
            accessibilityRole="header"
            style={{ fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.text }}
          >
            Two-step verification
          </Text>
          <Text style={{ fontSize: fontSize.md, color: colors.textSecondary }}>
            Enter the 6-digit code from your authenticator app.
          </Text>
          <TextInput
            value={mfaCode}
            onChangeText={(t) => setMfaCode(t.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            accessibilityLabel="Verification code"
            style={{
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              fontSize: 22,
              letterSpacing: 8,
              textAlign: "center",
              color: colors.text,
              backgroundColor: colors.surface,
            }}
          />
          {error && (
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={{ color: colors.error }}
            >
              {error}
            </Text>
          )}
          <TouchableOpacity
            onPress={handleVerifyMfa}
            disabled={isLoading || mfaCode.length !== 6}
            accessibilityRole="button"
            accessibilityLabel="Verify"
            accessibilityState={{
              disabled: isLoading || mfaCode.length !== 6,
              busy: isLoading,
            }}
            style={{
              backgroundColor: colors.primary,
              borderRadius: borderRadius.md,
              minHeight: 48,
              alignItems: "center",
              justifyContent: "center",
              opacity: isLoading || mfaCode.length !== 6 ? 0.5 : 1,
            }}
          >
            {isLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontWeight: fontWeight.semibold }}>Verify</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void cancelMfa()}
            accessibilityRole="button"
            style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ color: colors.textSecondary }}>Cancel</Text>
          </TouchableOpacity>
          <Text style={{ fontSize: fontSize.sm, color: colors.textSecondary }}>
            Lost your authenticator? Use a backup code on fynvita.com, then
            sign in here again.
          </Text>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{
        flex: 1,
        backgroundColor: colors.background,
        padding: spacing.lg,
      }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={{ alignItems: "center", marginTop: 60, marginBottom: 40 }}>
        <View
          style={{
            width: 80,
            height: 80,
            borderRadius: 40,
            backgroundColor: withOpacity(colors.primary, 0.1),
            alignItems: "center",
            justifyContent: "center",
            marginBottom: spacing.md,
          }}
        >
          <Ionicons name="card-outline" size={40} color={colors.primary} />
        </View>
        <Text
          accessibilityRole="header"
          style={{
            fontSize: fontSize.xxl + 4,
            fontWeight: fontWeight.bold,
            color: colors.text,
            marginBottom: spacing.xs,
          }}
        >
          Fynvita
        </Text>
        <Text style={{ fontSize: fontSize.md, color: colors.textSecondary }}>
          Sign in to your account
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        {(formError || error) && (
          <View
            style={{
              backgroundColor: withOpacity(colors.error, 0.1),
              padding: spacing.md,
              borderRadius: borderRadius.md,
              marginBottom: spacing.md,
            }}
          >
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={{ color: colors.error, textAlign: "center" }}
            >
              {formError || error}
            </Text>
          </View>
        )}

        <View style={{ marginBottom: spacing.md }}>
          <Text
            style={{
              fontSize: fontSize.sm,
              fontWeight: fontWeight.medium,
              color: colors.text,
              marginBottom: spacing.xs,
            }}
          >
            Email
          </Text>
          <TextInput
            style={{
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              fontSize: fontSize.md,
              color: colors.text,
            }}
            accessibilityLabel="Email"
            placeholder="you@example.com"
            placeholderTextColor={colors.textSecondary}
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              if (formError) setFormError(null);
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
        </View>

        <View style={{ marginBottom: spacing.md }}>
          <Text
            style={{
              fontSize: fontSize.sm,
              fontWeight: fontWeight.medium,
              color: colors.text,
              marginBottom: spacing.xs,
            }}
          >
            Password
          </Text>
          <TextInput
            style={{
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: borderRadius.md,
              padding: spacing.md,
              fontSize: fontSize.md,
              color: colors.text,
            }}
            accessibilityLabel="Password"
            placeholder="Enter your password"
            placeholderTextColor={colors.textSecondary}
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              if (formError) setFormError(null);
            }}
            secureTextEntry
            autoComplete="password"
          />
        </View>

        <TouchableOpacity
          style={{
            alignSelf: "flex-end",
            minHeight: 44,
            justifyContent: "center",
            marginBottom: spacing.md,
          }}
          onPress={() => router.push("/(auth)/forgot-password")}
          accessibilityRole="button"
        >
          <Text style={{ color: colors.primary, fontSize: fontSize.sm }}>
            Forgot password?
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={{
            backgroundColor: colors.primary,
            padding: spacing.md,
            minHeight: 48,
            borderRadius: borderRadius.md,
            alignItems: "center",
            justifyContent: "center",
          }}
          onPress={handleLogin}
          disabled={isLoading}
          accessibilityRole="button"
          accessibilityLabel="Sign In"
          accessibilityState={{ disabled: isLoading, busy: isLoading }}
        >
          {isLoading ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text
              style={{
                color: colors.white,
                fontSize: fontSize.md,
                fontWeight: fontWeight.semibold,
              }}
            >
              Sign In
            </Text>
          )}
        </TouchableOpacity>
      </View>

      <View
        style={{
          flexDirection: "row",
          justifyContent: "center",
          alignItems: "center",
          paddingBottom: 28,
        }}
      >
        <Text style={{ color: colors.textSecondary }}>
          Don&apos;t have an account?{" "}
        </Text>
        <Link
          href="/(auth)/register"
          accessibilityRole="link"
          style={{ paddingVertical: 12, paddingHorizontal: 4 }}
        >
          <Text
            style={{ color: colors.primary, fontWeight: fontWeight.semibold }}
          >
            Sign up
          </Text>
        </Link>
      </View>
    </KeyboardAvoidingView>
  );
}
