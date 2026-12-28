/**
 * No service builds a weekly summary yet, so this page says so and points to
 * the live figures. It used to show one invented week to every reader.
 */

"use client";

import { WhenGeminiOn } from "@/components/ai/GeminiGate";
import GeminiPodcastStudio from "@/components/ai/GeminiPodcastStudio";
import { EmptyPanel, PageHeader } from "@/components/credit/ScreenParts";

const LIVE_FIGURES = [
  { href: "/financial/spending", label: "See your spending" },
  { href: "/financial/bills", label: "See your bills" },
  { href: "/credit-monitoring", label: "See your credit scores" },
];

export default function WeeklySummaryPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Weekly summary"
        back={{ href: "/insights", label: "Insights" }}
      />
      <EmptyPanel
        title="Weekly summaries are not available yet"
        actions={LIVE_FIGURES}
      >
        You can still see your current figures on these pages.
      </EmptyPanel>
      <WhenGeminiOn>
        <div className="mt-8 overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800">
          <GeminiPodcastStudio defaultTopic="Weekly Financial Vitality Briefing" />
        </div>
      </WhenGeminiOn>
    </div>
  );
}
