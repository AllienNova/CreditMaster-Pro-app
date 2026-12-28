"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { EducationalTooltip } from "@/components/onboarding/EducationalTooltip";
import { ImpactCalculator } from "@/components/onboarding/ImpactCalculator";
import {
  GOAL_CATEGORIES,
  GOAL_OPTIONS,
  SCORE_RANGES,
  SCORE_UNKNOWN,
  TIMEFRAMES,
  hasCreditGoal,
} from "@/components/onboarding/goal-options";
import {
  StepGate,
  StepHeading,
  StepNav,
} from "@/components/onboarding/StepShell";
import { CARD, choiceClass } from "@/components/onboarding/step-styles";
import {
  useOnboardingStep,
  type StepData,
} from "@/components/onboarding/useOnboardingStep";
import { Icon } from "@/components/ui/Icon";

interface Choice {
  id: string;
  label: string;
  description?: string;
}

const CURRENT_SCORE_CHOICES: Choice[] = [
  ...SCORE_RANGES,
  { id: SCORE_UNKNOWN, label: "I don't know", description: "That's fine" },
];
const FIRST_TARGET_RANGE = 2;
const TARGET_SCORE_CHOICES: Choice[] = SCORE_RANGES.slice(FIRST_TARGET_RANGE);

function savedString(saved: StepData, key: string): string {
  const value = saved[key];
  return typeof value === "string" ? value : "";
}

function savedGoals(saved: StepData): string[] {
  const value = saved.selectedGoals;
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string =>
    GOAL_OPTIONS.some((goal) => goal.id === id),
  );
}

/** One question, single answer. Pressing the chosen answer again clears it. */
function ChoiceGroup({
  legend,
  help,
  choices,
  value,
  onChange,
}: {
  legend: string;
  help?: { title: string; content: string };
  choices: Choice[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset className={CARD}>
      <legend className="sr-only">{legend}</legend>
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          {legend}
        </h2>
        {help && <EducationalTooltip title={help.title} content={help.content} />}
        <span className="ml-auto text-sm text-gray-600 dark:text-slate-300">
          Optional
        </span>
      </div>
      <div className="flex flex-wrap gap-3">
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            aria-pressed={value === choice.id}
            onClick={() => onChange(value === choice.id ? "" : choice.id)}
            className={`rounded-lg border-2 px-4 py-3 text-gray-900 transition dark:text-white ${choiceClass(value === choice.id)}`}
          >
            <span className="block font-semibold">{choice.label}</span>
            {choice.description && (
              <span className="block text-xs text-gray-600 dark:text-slate-300">
                {choice.description}
              </span>
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function GoalsForm({ step }: { step: ReturnType<typeof useOnboardingStep> }) {
  const router = useRouter();
  const { saved, saveDraft } = step;
  const [selectedGoals, setSelectedGoals] = useState(() => savedGoals(saved));
  const [timeframe, setTimeframe] = useState(() =>
    savedString(saved, "timeframe"),
  );
  const [currentScore, setCurrentScore] = useState(() =>
    savedString(saved, "currentScore"),
  );
  const [targetScore, setTargetScore] = useState(() =>
    savedString(saved, "targetScore"),
  );
  const [category, setCategory] = useState("all");
  const [goalError, setGoalError] = useState<string | null>(null);

  useEffect(() => {
    saveDraft({ selectedGoals, timeframe, currentScore, targetScore });
  }, [selectedGoals, timeframe, currentScore, targetScore, saveDraft]);

  const toggleGoal = (id: string) => {
    setGoalError(null);
    setSelectedGoals((goals) =>
      goals.includes(id) ? goals.filter((g) => g !== id) : [...goals, id],
    );
  };

  const handleContinue = async () => {
    if (selectedGoals.length === 0) {
      setGoalError("Pick at least one goal, or choose Skip for now at the top.");
      return;
    }
    const data = { selectedGoals, timeframe, currentScore, targetScore };
    if (await step.completeStep(data)) router.push("/onboarding/connect");
  };

  const visibleGoals = GOAL_OPTIONS.filter(
    (goal) => category === "all" || goal.category === category,
  );

  return (
    <div>
      <StepHeading title="Set your goals">
        Pick what you want to work on. Your first steps come from these
        answers.
      </StepHeading>

      <div className="space-y-6">
        <section aria-labelledby="goal-choices" className={CARD}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2
              id="goal-choices"
              className="text-lg font-semibold text-gray-900 dark:text-white"
            >
              What are your goals?
            </h2>
            <span
              aria-live="polite"
              className="text-sm text-gray-600 dark:text-slate-300"
            >
              {selectedGoals.length} selected
            </span>
          </div>

          <div
            role="group"
            aria-label="Filter goals"
            className="mb-4 flex flex-wrap gap-2 border-b border-gray-200 pb-4 dark:border-slate-700"
          >
            {GOAL_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={category === cat.id}
                onClick={() => setCategory(cat.id)}
                className={`rounded-full px-3 py-1.5 text-sm transition ${
                  category === cat.id
                    ? "bg-emerald-100 font-medium text-emerald-700"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {visibleGoals.map((goal) => {
              const selected = selectedGoals.includes(goal.id);
              return (
                <button
                  key={goal.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleGoal(goal.id)}
                  className={`flex items-start gap-3 rounded-lg border-2 p-4 text-left transition ${choiceClass(selected)}`}
                >
                  <Icon
                    name={goal.icon}
                    className="h-6 w-6 shrink-0 text-emerald-600"
                  />
                  <span className="flex-1">
                    <span className="block font-medium text-gray-900 dark:text-white">
                      {goal.title}
                    </span>
                    <span className="block text-sm text-gray-600 dark:text-slate-300">
                      {goal.description}
                    </span>
                  </span>
                  {selected && (
                    <CheckCircleIcon
                      aria-hidden="true"
                      className="h-5 w-5 shrink-0 text-emerald-500"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {hasCreditGoal(selectedGoals) && (
          <>
            <ChoiceGroup
              legend="What's your credit score range now?"
              help={{
                title: "Credit score ranges",
                content:
                  "These are the FICO ranges. Lenders use different scores and set their own cutoffs, so the same number can be treated differently by two lenders.",
              }}
              choices={CURRENT_SCORE_CHOICES}
              value={currentScore}
              onChange={setCurrentScore}
            />
            <ChoiceGroup
              legend="What range are you aiming for?"
              choices={TARGET_SCORE_CHOICES}
              value={targetScore}
              onChange={setTargetScore}
            />
          </>
        )}

        <ChoiceGroup
          legend="When do you want to check in on this?"
          choices={TIMEFRAMES}
          value={timeframe}
          onChange={setTimeframe}
        />

        {hasCreditGoal(selectedGoals) && (
          <ImpactCalculator
            currentScore={currentScore}
            targetScore={targetScore}
            timeframe={timeframe}
            selectedGoals={selectedGoals}
          />
        )}
      </div>

      <StepNav
        back={{ href: "/onboarding/profile" }}
        nextLabel="Next: connect"
        onNext={() => void handleContinue()}
        saving={step.saving}
        error={goalError ?? step.saveError}
      />
    </div>
  );
}

export default function OnboardingGoalsPage() {
  const step = useOnboardingStep(3);
  return (
    <StepGate status={step.status} title="Set your goals" onRetry={step.retry}>
      {() => <GoalsForm step={step} />}
    </StepGate>
  );
}
