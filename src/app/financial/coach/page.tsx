"use client";

import { useState } from "react";
import AIFinancialCoach from "@/components/financial/AIFinancialCoach";
import { isGeminiToolOn, useGeminiAvailability } from "@/hooks/useGeminiAvailability";
import GeminiLiveCoach from "@/components/ai/GeminiLiveCoach";
import GeminiResearchPanel from "@/components/ai/GeminiResearchPanel";
import GeminiPodcastStudio from "@/components/ai/GeminiPodcastStudio";
import GeminiQuantSimulator from "@/components/ai/GeminiQuantSimulator";
import GeminiCallShield from "@/components/ai/GeminiCallShield";

type CoachTab =
	| "overview"
	| "voice"
	| "research"
	| "podcast"
	| "simulator"
	| "calls";

const OVERVIEW_TAB: { id: CoachTab; label: string } = { id: "overview", label: "Action plan" };
const GEMINI_TABS: { id: CoachTab; label: string }[] = [
	{ id: "voice", label: "Live voice" },
	{ id: "research", label: "Research" },
	{ id: "podcast", label: "Podcast" },
	{ id: "simulator", label: "Simulator" },
	{ id: "calls", label: "Call notes" },
];

export default function AIFinancialCoachPage() {
	const [activeTab, setActiveTab] = useState<CoachTab>("overview");
	const toolsOn = isGeminiToolOn(useGeminiAvailability());
	const tabs = toolsOn ? [OVERVIEW_TAB, ...GEMINI_TABS] : [OVERVIEW_TAB];

	return (
		<div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
			<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
				{/* Header */}
				<div className="mb-6 flex flex-wrap items-end justify-between gap-4">
					<div>
						<h1 className="text-3xl font-bold text-gray-900 dark:text-white">
							AI Financial Coach
						</h1>
						<p className="mt-2 text-gray-600 dark:text-slate-400">
							Holistic guidance across credit, cash flow, debt, investing,
							student loans, and taxes.
						</p>
					</div>

					{toolsOn && (
					<div
						role="tablist"
						aria-label="Coach workspace mode"
						className="inline-flex flex-wrap rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 shadow-sm"
					>
						{tabs.map((tab) => (
							<button
								key={tab.id}
								role="tab"
								aria-selected={activeTab === tab.id}
								type="button"
								onClick={() => setActiveTab(tab.id)}
								className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
									activeTab === tab.id
										? "bg-emerald-700 text-white"
										: "text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-700"
								}`}
							>
								{tab.label}
							</button>
						))}
					</div>
					)}
				</div>

				{/* Coach Content */}
				{activeTab === "overview" && <AIFinancialCoach />}
				{activeTab === "voice" && (
					<div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
						<GeminiLiveCoach focusArea="budget, debt payoff, and credit vitality" />
					</div>
				)}
				{activeTab === "research" && (
					<div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
						<GeminiResearchPanel focusArea="personal finance and credit rules" />
					</div>
				)}
				{activeTab === "podcast" && (
					<div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
						<GeminiPodcastStudio defaultTopic="Personal Finance & Credit Coaching Briefing" />
					</div>
				)}
				{activeTab === "simulator" && (
					<div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
						<GeminiQuantSimulator />
					</div>
				)}
				{activeTab === "calls" && (
					<div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
						<GeminiCallShield />
					</div>
				)}
			</div>
		</div>
	);
}
