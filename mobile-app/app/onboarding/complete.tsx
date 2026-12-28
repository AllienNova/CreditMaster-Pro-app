/**
 * Onboarding step 4: records that setup is finished, then says so.
 *
 * completeOnboarding() rejects when the write fails. The screen says "You're
 * set up" only once the server has it: a tick over a write that never landed
 * sent the user back through these steps at the next launch, unexplained.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../src/hooks/useTheme";
import { withOpacity } from "../../src/constants/theme";
import { Button } from "../../src/components/Button";
import { useAuthStore } from "../../src/store/authStore";

const NEXT_STEPS = [
  {
    icon: "analytics",
    title: "See your credit page",
    description: "What you can do before we can get credit reports",
    route: "/(tabs)/credit",
  },
  {
    icon: "document-text",
    title: "Draft a dispute letter",
    description: "For something wrong on your own copy of a report",
    route: "/dispute/create",
  },
  {
    icon: "build",
    title: "Learn about building credit",
    description: "What affects a score, and what to work on",
    route: "/credit-builder",
  },
  {
    icon: "business",
    title: "Check your linked accounts",
    description: "Link a bank, or see what is linked",
    route: "/settings/connected-accounts",
  },
];

type SaveState = "saving" | "saved" | "failed";

const HEADINGS: Record<SaveState, string> = {
  saving: "Finishing your setup",
  saved: "You're set up",
  failed: "Setup not finished",
};

export default function OnboardingCompleteScreen() {
  const { colors, spacing, borderRadius, fontSize, fontWeight } = useTheme();
  const { completeOnboarding } = useAuthStore();
  const [saving, setSaving] = useState(true);
  const [saveFailed, setSaveFailed] = useState(false);
  const savingRef = useRef(false);

  const save = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveFailed(false);
    try {
      await completeOnboarding();
    } catch {
      setSaveFailed(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [completeOnboarding]);

  const state: SaveState = saving ? "saving" : saveFailed ? "failed" : "saved";

  useEffect(() => {
    void save();
  }, [save]);

  const body = {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    textAlign: "center" as const,
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top"]}
    >
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, flexGrow: 1 }}
      >
        <View
          style={{ alignItems: "center", marginVertical: spacing.lg }}
          accessibilityLiveRegion="polite"
        >
          {state === "saving" ? (
            <ActivityIndicator
              size="large"
              color={colors.primary}
              accessibilityLabel="Saving"
            />
          ) : (
            <Ionicons
              name={state === "saved" ? "checkmark-circle" : "alert-circle"}
              size={72}
              color={state === "saved" ? colors.success : colors.warning}
            />
          )}
          <Text
            accessibilityRole="header"
            style={{
              fontSize: 28,
              fontWeight: fontWeight.bold,
              color: colors.text,
              textAlign: "center",
              marginVertical: spacing.sm,
            }}
          >
            {HEADINGS[state]}
          </Text>
          {state === "failed" ? (
            <>
              <Text accessibilityRole="alert" style={body}>
                We couldn&apos;t record that you finished setup. Your answers
                are kept. Until this saves, the app may ask you to do setup
                again.
              </Text>
              <Button
                title="Try again"
                variant="outline"
                onPress={() => void save()}
                style={{ marginTop: spacing.md }}
              />
            </>
          ) : null}
        </View>

        {state === "saving" ? null : (
          <View>
            <Text
              accessibilityRole="header"
              style={{
                fontSize: fontSize.lg,
                fontWeight: fontWeight.semibold,
                color: colors.text,
                marginBottom: spacing.md,
              }}
            >
              What&apos;s next
            </Text>
            {NEXT_STEPS.map((step) => (
              <TouchableOpacity
                key={step.route}
                accessibilityRole="button"
                accessibilityLabel={`${step.title}. ${step.description}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: colors.surface,
                  borderRadius: borderRadius.lg,
                  padding: spacing.md,
                  marginBottom: spacing.sm,
                }}
                onPress={() => router.replace(step.route as never)}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: withOpacity(colors.primary, 0.08),
                    justifyContent: "center",
                    alignItems: "center",
                    marginRight: spacing.md,
                  }}
                >
                  <Ionicons
                    name={step.icon as keyof typeof Ionicons.glyphMap}
                    size={24}
                    color={colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: fontWeight.semibold,
                      color: colors.text,
                    }}
                  >
                    {step.title}
                  </Text>
                  <Text
                    style={{
                      fontSize: 13,
                      color: colors.textSecondary,
                      marginTop: 2,
                    }}
                  >
                    {step.description}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      <View style={{ padding: spacing.lg, paddingBottom: spacing.xl }}>
        <Button
          title={state === "failed" ? "Go to dashboard anyway" : "Go to dashboard"}
          disabled={state === "saving"}
          onPress={() => router.replace("/(tabs)")}
        />
      </View>
    </SafeAreaView>
  );
}
