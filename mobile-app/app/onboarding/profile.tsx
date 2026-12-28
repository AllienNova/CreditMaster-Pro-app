/**
 * Onboarding step 1: name, and optionally phone and date of birth.
 *
 * No Social Security number: no route this wizard calls takes one.
 */

import React, { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import { useTheme } from "../../src/hooks/useTheme";
import { Card } from "../../src/components/Card";
import { Input } from "../../src/components/Input";
import { OnboardingStep } from "../../src/components/onboarding/OnboardingStep";
import {
  birthDateProblem,
  formatBirthDate,
} from "../../src/components/onboarding/birthDate";
import { useAuthStore } from "../../src/store/authStore";
import { useOnboardingProgress } from "../../src/hooks/useOnboardingProgress";

const STEP = 1;
const SAVE_FAILED =
  "We couldn't save your profile. Your answers are still on this page. Try again.";

export default function OnboardingProfileScreen() {
  const { colors, fontSize } = useTheme();
  const { user, updateProfile } = useAuthStore();
  const {
    progress: savedProgress,
    loading,
    completeStep,
  } = useOnboardingProgress();
  // Sign-up already asked for a name, which the account holds as one field.
  const [heldFirst = "", ...heldRest] = (user?.name ?? "").trim().split(/\s+/);
  const [firstName, setFirstName] = useState(user?.firstName || heldFirst);
  const [lastName, setLastName] = useState(
    user?.lastName || heldRest.join(" "),
  );
  // Starts from the phone on file: starting blank, Continue cleared it.
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [birthProblem, setBirthProblem] = useState<string | null>(null);
  const hydratedRef = useRef(false);
  const savingRef = useRef(false);

  // Saved answers win over the auth profile: they are what this user typed on a
  // previous run of the wizard that ended before it reached updateProfile().
  // This cannot be a useState initialiser: progress loads asynchronously, so
  // at first render form_data is still empty and the answers would never show.
  useEffect(() => {
    if (loading || hydratedRef.current) return;
    hydratedRef.current = true;

    const saved = (savedProgress.form_data?.profile ?? {}) as Record<
      string,
      string | undefined
    >;
    if (saved.firstName) setFirstName(saved.firstName);
    if (saved.lastName) setLastName(saved.lastName);
    if (saved.phone) setPhone(saved.phone);
    if (saved.dateOfBirth) setDateOfBirth(formatBirthDate(saved.dateOfBirth));
  }, [loading, savedProgress.form_data]);

  const handleContinue = async () => {
    if (savingRef.current) return;
    const wrongDate = birthDateProblem(dateOfBirth);
    setBirthProblem(wrongDate);
    if (wrongDate) return;

    savingRef.current = true;
    setSaving(true);
    setProblem(null);
    const answers = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim(),
      dateOfBirth,
    };
    let saved = true;
    try {
      await updateProfile(answers);
    } catch {
      saved = false;
    }
    // Recorded even when the profile write failed, so a failed write does not
    // also cost the user the answers they typed.
    await completeStep(STEP, { profile: answers });
    savingRef.current = false;
    setSaving(false);

    if (!saved) {
      setProblem(SAVE_FAILED);
      return;
    }
    router.push("/onboarding/goals");
  };

  return (
    <OnboardingStep
      step={STEP}
      title="Set up your profile"
      intro="Your letters are signed with this name. We don't ask for your Social Security number here."
      problem={problem}
      busy={saving}
      disabled={!firstName.trim() || !lastName.trim()}
      onContinue={() => void handleContinue()}
      onSkip={() => router.push("/onboarding/goals")}
      onBack={() => router.back()}
    >
      <Card>
        <Input
          label="First name"
          accessibilityLabel="First name, required"
          value={firstName}
          onChangeText={setFirstName}
          placeholder="Enter your first name"
          autoCapitalize="words"
          autoComplete="given-name"
          textContentType="givenName"
        />
        <Input
          label="Last name"
          accessibilityLabel="Last name, required"
          value={lastName}
          onChangeText={setLastName}
          placeholder="Enter your last name"
          autoCapitalize="words"
          autoComplete="family-name"
          textContentType="familyName"
        />
        <Input
          label="Phone number (optional)"
          accessibilityLabel="Phone number, optional"
          value={phone}
          onChangeText={setPhone}
          placeholder="(555) 123-4567"
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
        />
        <Input
          label="Date of birth (optional)"
          accessibilityLabel="Date of birth, optional"
          accessibilityHint="Month, day, year. Used to confirm you are at least 18."
          value={dateOfBirth}
          onChangeText={(typed) => {
            setDateOfBirth(formatBirthDate(typed));
            setBirthProblem(null);
          }}
          placeholder="MM/DD/YYYY"
          keyboardType="number-pad"
          error={birthProblem ?? undefined}
        />
        <Text style={{ fontSize: fontSize.xs, color: colors.textSecondary }}>
          Used to confirm you are at least 18.
        </Text>
      </Card>
    </OnboardingStep>
  );
}
