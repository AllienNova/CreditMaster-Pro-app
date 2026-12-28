/**
 * Onboarding step 3: link a bank.
 *
 * Credit bureaus are not offered: Fynvita cannot get reports from them yet
 * (GET /credit-bureau/connect has no bureau to connect to), so a Connect
 * button here could only fail or pretend.
 */

import React, { useRef, useState } from "react";
import { Alert, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../src/hooks/useTheme";
import { Card } from "../../src/components/Card";
import { OnboardingStep } from "../../src/components/onboarding/OnboardingStep";
import { PlaidHostedLink } from "../../src/components/PlaidHostedLink";
import { useOnboardingProgress } from "../../src/hooks/useOnboardingProgress";
import { useAuthStore } from "../../src/store/authStore";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

const STEP = 3;
/** The site the three bureaus run for free reports, per the CFPB and FTC. */
const FREE_REPORTS_URL = "https://www.annualcreditreport.com";

export default function OnboardingConnectScreen() {
  const { colors, spacing, fontSize, fontWeight } = useTheme();
  const { user } = useAuthStore();
  const { completeStep } = useOnboardingProgress();
  const [bankConnected, setBankConnected] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const handleContinue = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    await completeStep(STEP, { bankConnected });
    savingRef.current = false;
    setSaving(false);
    router.push("/onboarding/complete");
  };

  const handleSkip = () => {
    Alert.alert(
      "Skip linking a bank?",
      "You can link one later in Settings, under Connected Accounts. Spending, bills and balances stay empty until then.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Skip", onPress: () => router.push("/onboarding/complete") },
      ],
    );
  };

  const openFreeReports = () => {
    openExternalUrl(FREE_REPORTS_URL).catch(() =>
      Alert.alert(
        "Could not open your browser",
        "Go to annualcreditreport.com to get your free reports.",
      ),
    );
  };

  const heading = {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: spacing.sm,
  };
  const body = {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    lineHeight: 20,
  };

  return (
    <OnboardingStep
      step={STEP}
      title="Link your bank"
      intro="Link a bank to see spending, bills and balances. You can also do this later."
      busy={saving}
      onContinue={() => void handleContinue()}
      onSkip={handleSkip}
      onBack={() => router.back()}
    >
      <Card>
        <Text accessibilityRole="header" style={heading}>
          Bank account (optional)
        </Text>
        <Text style={body}>
          You sign in with your bank through Plaid, so we never see your
          password. Access is read-only, and you can remove the link in
          Settings.
        </Text>
        {bankConnected ? (
          <View
            accessible
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginTop: spacing.md,
            }}
          >
            <Ionicons
              name="checkmark-circle"
              size={20}
              color={colors.success}
            />
            <Text style={{ ...body, color: colors.text, marginLeft: 8 }}>
              Bank linked
            </Text>
          </View>
        ) : user?.id ? (
          // The real flow: hosted link, callback, then exchange-token. The
          // route wants a userId matching the caller's, hence the guard.
          <PlaidHostedLink
            userId={user.id}
            onSuccess={() => setBankConnected(true)}
            onExit={(error) => {
              if (error) {
                Alert.alert(
                  "Could not link your bank",
                  "Nothing was linked. You can try again, or skip and link it later in Settings.",
                );
              }
            }}
          />
        ) : null}
      </Card>

      <Card style={{ marginTop: spacing.md }}>
        <Text accessibilityRole="header" style={heading}>
          Credit reports
        </Text>
        <Text style={body}>
          Fynvita can&apos;t get or read credit reports yet. If something on
          your own copy is wrong, you can draft a dispute letter about it. You
          can get free copies at annualcreditreport.com.
        </Text>
        <TouchableOpacity
          onPress={openFreeReports}
          accessibilityRole="link"
          accessibilityLabel="Get your free credit reports"
          accessibilityHint="Opens annualcreditreport.com in your browser"
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text
            style={{
              fontSize: fontSize.sm,
              color: colors.primary,
              fontWeight: fontWeight.semibold,
            }}
          >
            Get your free reports
          </Text>
        </TouchableOpacity>
      </Card>
    </OnboardingStep>
  );
}
