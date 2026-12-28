"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PersonalizedActionPlan } from "@/components/onboarding/PersonalizedActionPlan";
import { GOAL_OPTIONS } from "@/components/onboarding/goal-options";
import { formatPayDate, readPayday } from "@/components/onboarding/payday";
import { StepGate, StepHeading } from "@/components/onboarding/StepShell";
import {
  CARD,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from "@/components/onboarding/step-styles";
import {
  useOnboardingStep,
  type StepData,
} from "@/components/onboarding/useOnboardingStep";
import { readIntendedPlan } from "@/lib/billing/intended-plan";

type FinishState = "saving" | "saved" | "error";

/** Record that setup is finished. Without it every sign-in looks like a new account. */
function useFinishOnboarding() {
  const [state, setState] = useState<FinishState>("saving");
  const startedRef = useRef(false);

  const finish = useCallback(async () => {
    setState("saving");
    const response = await fetch("/api/onboarding/complete", {
      method: "POST",
    }).catch(() => null);
    setState(response?.ok ? "saved" : "error");
  }, []);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void finish();
  }, [finish]);

  return { state, retry: finish };
}

function text(data: StepData, key: string): string {
  const value = data[key];
  return typeof value === "string" ? value : "";
}

function CompleteSummary({ formData }: { formData: Record<string, StepData> }) {
  const { state, retry } = useFinishOnboarding();
  // Plan chosen on /pricing before signup, carried here so the user can finish
  // what they came for instead of landing on Free.
  const [intendedPlan, setIntendedPlan] = useState<string | null>(null);
  useEffect(() => {
    setIntendedPlan(readIntendedPlan());
  }, []);

  const goalsData = formData.step_3 ?? {};
  const connectData = formData.step_4 ?? {};
  const goalIds = Array.isArray(goalsData.selectedGoals)
    ? goalsData.selectedGoals.filter((g): g is string => typeof g === "string")
    : [];
  const goals = GOAL_OPTIONS.filter((goal) => goalIds.includes(goal.id));
  const payday = readPayday(connectData);

  return (
    <div>
      <StepHeading title="You're set up">
        {goals.length > 0
          ? `You picked: ${goals.map((goal) => goal.title.toLowerCase()).join(", ")}.`
          : "You haven't picked any goals yet. You can start from your dashboard."}
      </StepHeading>

      <div className="space-y-6">
        {state === "error" && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700"
          >
            <p className="mb-3">
              We couldn&apos;t record that you finished setup. Your answers are
              saved.
            </p>
            <button
              type="button"
              onClick={() => void retry()}
              className={SECONDARY_BUTTON}
            >
              Try again
            </button>
          </div>
        )}

        {intendedPlan && (
          <section
            aria-labelledby="finish-plan"
            className="flex flex-col justify-between gap-4 rounded-xl border-2 border-emerald-200 bg-emerald-50 p-6 sm:flex-row sm:items-center"
          >
            <div>
              <h2
                id="finish-plan"
                className="font-semibold text-gray-900 dark:text-white"
              >
                Finish activating your{" "}
                <span className="capitalize">
                  {intendedPlan.replace(/[-_]/g, " ")}
                </span>{" "}
                plan
              </h2>
              <p className="text-sm text-gray-600 dark:text-slate-300">
                You picked it before signing up. You haven&apos;t been charged.
              </p>
            </div>
            <Link
              href={`/billing/subscription?plan=${encodeURIComponent(intendedPlan)}`}
              className={PRIMARY_BUTTON}
            >
              Continue to checkout
            </Link>
          </section>
        )}

        {connectData.paydaySaved === true && payday.nextPayDate && (
          <section aria-labelledby="payday-saved" className={CARD}>
            <h2
              id="payday-saved"
              className="font-semibold text-gray-900 dark:text-white"
            >
              Payday added
            </h2>
            <p className="text-sm text-gray-600 dark:text-slate-300">
              Next payday: {formatPayDate(payday.nextPayDate)}. The countdown is
              on your dashboard.
            </p>
          </section>
        )}

        <PersonalizedActionPlan
          selectedGoals={goalIds}
          currentScore={text(goalsData, "currentScore")}
          targetScore={text(goalsData, "targetScore")}
          timeframe={text(goalsData, "timeframe")}
        />

        <section aria-labelledby="credit-report" className={CARD}>
          <h2
            id="credit-report"
            className="mb-1 font-semibold text-gray-900 dark:text-white"
          >
            We haven&apos;t seen a credit report yet
          </h2>
          <p className="mb-4 text-sm text-gray-600 dark:text-slate-300">
            Nothing here is based on one, and Fynvita can&apos;t read reports
            yet. If something on your own copy is wrong, you can describe it and
            draft a letter.
          </p>
          <Link
            href="/disputes/new"
            className={SECONDARY_BUTTON}
          >
            Draft a letter
          </Link>
        </section>
      </div>

      <div className="mt-8 flex justify-between gap-4">
        <Link href="/onboarding/connect" className={SECONDARY_BUTTON}>
          Back
        </Link>
        <Link href="/dashboard" className={PRIMARY_BUTTON}>
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}

export default function OnboardingCompletePage() {
  const step = useOnboardingStep(5);
  return (
    <StepGate status={step.status} title="Finishing setup" onRetry={step.retry}>
      {() => <CompleteSummary formData={step.formData} />}
    </StepGate>
  );
}
