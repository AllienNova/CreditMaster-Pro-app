/**
 * The frame the three question steps share: back, skip, progress, a heading,
 * the questions, any problem, and one Continue button.
 */
import React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../hooks/useTheme";
import { Button } from "../Button";

const STEPS = 4;

export interface OnboardingStepProps {
  step: number;
  title: string;
  intro: string;
  children: React.ReactNode;
  /** What went wrong with the last Continue. */
  problem?: string | null;
  /** A short line under the button. */
  note?: string;
  busy: boolean;
  disabled?: boolean;
  onContinue: () => void;
  onSkip: () => void;
  onBack: () => void;
}

export function OnboardingStep({
  step,
  title,
  intro,
  children,
  problem,
  note,
  busy,
  disabled = false,
  onContinue,
  onSkip,
  onBack,
}: OnboardingStepProps) {
  const { colors, spacing, fontSize, fontWeight } = useTheme();

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top"]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
            }}
          >
            <TouchableOpacity
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={{
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onSkip}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Skip this step"
              accessibilityState={{ disabled: busy }}
              style={{
                minWidth: 44,
                minHeight: 44,
                paddingHorizontal: spacing.sm,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: fontSize.md, color: colors.primary }}>
                Skip
              </Text>
            </TouchableOpacity>
          </View>

          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`Step ${step} of ${STEPS}`}
            accessibilityValue={{ min: 0, max: STEPS, now: step }}
            style={{ paddingHorizontal: spacing.lg, marginBottom: spacing.lg }}
          >
            <View
              style={{
                height: 4,
                backgroundColor: colors.border,
                borderRadius: 2,
              }}
            >
              <View
                style={{
                  height: "100%",
                  backgroundColor: colors.primary,
                  borderRadius: 2,
                  width: `${(step / STEPS) * 100}%`,
                }}
              />
            </View>
            <Text
              style={{
                fontSize: fontSize.xs,
                color: colors.textSecondary,
                marginTop: spacing.sm,
                textAlign: "center",
              }}
            >
              Step {step} of {STEPS}
            </Text>
          </View>

          <View style={{ paddingHorizontal: spacing.lg }}>
            <Text
              accessibilityRole="header"
              style={{
                fontSize: 28,
                fontWeight: fontWeight.bold,
                color: colors.text,
                marginBottom: spacing.sm,
              }}
            >
              {title}
            </Text>
            <Text
              style={{
                fontSize: fontSize.md,
                color: colors.textSecondary,
                marginBottom: spacing.lg,
              }}
            >
              {intro}
            </Text>
            {children}
          </View>
        </ScrollView>

        <View style={{ padding: spacing.lg, paddingBottom: spacing.xl }}>
          {problem ? (
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              style={{
                fontSize: fontSize.sm,
                color: colors.error,
                marginBottom: spacing.md,
              }}
            >
              {problem}
            </Text>
          ) : null}
          <Button
            title="Continue"
            onPress={onContinue}
            loading={busy}
            disabled={disabled}
            accessibilityLabel={busy ? "Saving" : "Continue"}
          />
          {note ? (
            <Text
              accessibilityLiveRegion="polite"
              style={{
                fontSize: 13,
                color: colors.textSecondary,
                textAlign: "center",
                marginTop: spacing.md,
              }}
            >
              {note}
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
