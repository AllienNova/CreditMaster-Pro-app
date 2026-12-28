/**
 * Nothing records a journey yet, so this page points to goals, which are
 * saved. It used to show every reader the same half-finished journey.
 */

"use client";

import { WhenGeminiOn } from "@/components/ai/GeminiGate";
import GeminiVisualStudio from "@/components/ai/GeminiVisualStudio";
import { EmptyPanel, PageHeader } from "@/components/credit/ScreenParts";

const NEXT_STEPS = [
  { href: "/financial/goals", label: "Set a money goal" },
  { href: "/credit-monitoring", label: "See your credit scores" },
];

export default function JourneyPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Your journey" />
      <EmptyPanel title="You have no journey yet" actions={NEXT_STEPS}>
        Journeys are not available yet. You can set a money goal now and track
        it.
      </EmptyPanel>
      <WhenGeminiOn>
        <div className="mt-8 overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800">
          <GeminiVisualStudio defaultPrompt="A path that leads to a financial goal" />
        </div>
      </WhenGeminiOn>
    </div>
  );
}
