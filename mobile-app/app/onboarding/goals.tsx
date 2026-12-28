/** Onboarding step 2: what the user wants to work on. */

import React, { useEffect, useRef, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../src/hooks/useTheme";
import { withOpacity } from "../../src/constants/theme";
import { OnboardingStep } from "../../src/components/onboarding/OnboardingStep";
import { useAuthStore } from "../../src/store/authStore";
import { useOnboardingProgress } from "../../src/hooks/useOnboardingProgress";

const STEP = 2;
const SAVE_FAILED =
  "We couldn't save your goals. Your choices are still on this page. Try again.";

const GOALS = [
  {
    id: "improve_score",
    icon: "trending-up",
    title: "Improve My Credit Score",
    description: "Learn what affects a score and what to work on",
    color: "#22C55E",
  },
  {
    id: "dispute_errors",
    icon: "document-text",
    title: "Dispute Errors",
    description: "Draft letters about mistakes on your report",
    color: "#3B82F6",
  },
  {
    id: "buy_home",
    icon: "home",
    title: "Buy a Home",
    description: "Get ready to apply for a mortgage",
    color: "#F59E0B",
  },
  {
    id: "buy_car",
    icon: "car",
    title: "Buy a Car",
    description: "Get ready to apply for a car loan",
    color: "#8B5CF6",
  },
  {
    id: "get_credit_card",
    icon: "card",
    title: "Get a Credit Card",
    description: "Learn what to compare before you apply",
    color: "#EC4899",
  },
  {
    id: "reduce_debt",
    icon: "wallet",
    title: "Reduce Debt",
    description: "Plan how to pay off what you owe",
    color: "#EF4444",
  },
  {
    id: "student_loans",
    icon: "school",
    title: "Manage Student Loans",
    description: "Look at your repayment options",
    color: "#06B6D4",
  },
  {
    id: "monitor_credit",
    icon: "shield-checkmark",
    title: "Keep Track of My Credit",
    description: "Keep your reports and disputes in one place",
    color: "#10B981",
  },
];

export default function OnboardingGoalsScreen() {
  const { colors, spacing, borderRadius, fontSize, fontWeight } = useTheme();
  const { updateProfile } = useAuthStore();
  const {
    progress: savedProgress,
    loading,
    completeStep,
  } = useOnboardingProgress();
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const hydratedRef = useRef(false);
  const savingRef = useRef(false);

  // Restore the picks from a previous run. Async load, so not a useState
  // initialiser: see the same note in profile.tsx.
  useEffect(() => {
    if (loading || hydratedRef.current) return;
    hydratedRef.current = true;

    const saved = savedProgress.form_data?.goals;
    if (Array.isArray(saved) && saved.length > 0) {
      setSelectedGoals(saved.filter((g): g is string => typeof g === "string"));
    }
  }, [loading, savedProgress.form_data]);

  const toggleGoal = (goalId: string) => {
    setSelectedGoals((prev) =>
      prev.includes(goalId)
        ? prev.filter((id) => id !== goalId)
        : [...prev, goalId],
    );
  };

  const handleContinue = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setProblem(null);
    let saved = true;
    try {
      await updateProfile({ goals: selectedGoals });
    } catch {
      saved = false;
    }
    // Recorded even when updateProfile threw, so a failed write does not also
    // cost the user the selections they made.
    await completeStep(STEP, { goals: selectedGoals });
    savingRef.current = false;
    setSaving(false);

    if (!saved) {
      setProblem(SAVE_FAILED);
      return;
    }
    router.push("/onboarding/connect");
  };

  return (
    <OnboardingStep
      step={STEP}
      title="What are your goals?"
      intro="Select all that apply."
      problem={problem}
      note={`${selectedGoals.length} goal${selectedGoals.length !== 1 ? "s" : ""} selected`}
      busy={saving}
      disabled={selectedGoals.length === 0}
      onContinue={() => void handleContinue()}
      onSkip={() => router.push("/onboarding/connect")}
      onBack={() => router.back()}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
        }}
      >
        {GOALS.map((goal) => {
          const isSelected = selectedGoals.includes(goal.id);
          return (
            <TouchableOpacity
              key={goal.id}
              accessibilityRole="checkbox"
              accessibilityLabel={`${goal.title}. ${goal.description}`}
              accessibilityState={{ checked: isSelected }}
              style={{
                width: "48%",
                backgroundColor: colors.surface,
                borderRadius: borderRadius.lg,
                padding: spacing.md,
                marginBottom: spacing.md,
                borderWidth: 2,
                borderColor: isSelected ? goal.color : colors.border,
              }}
              onPress={() => toggleGoal(goal.id)}
              activeOpacity={0.7}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  marginBottom: spacing.sm,
                }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    justifyContent: "center",
                    alignItems: "center",
                    backgroundColor: withOpacity(goal.color, 0.12),
                  }}
                >
                  <Ionicons
                    name={goal.icon as keyof typeof Ionicons.glyphMap}
                    size={24}
                    color={goal.color}
                  />
                </View>
                <Ionicons
                  name={isSelected ? "checkbox" : "square-outline"}
                  size={22}
                  color={isSelected ? goal.color : colors.textSecondary}
                />
              </View>
              <Text
                style={{
                  fontSize: fontSize.sm,
                  fontWeight: fontWeight.semibold,
                  color: colors.text,
                  marginBottom: spacing.xs,
                }}
              >
                {goal.title}
              </Text>
              <Text
                style={{
                  fontSize: fontSize.xs,
                  color: colors.textSecondary,
                  lineHeight: 16,
                }}
              >
                {goal.description}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </OnboardingStep>
  );
}
