"use client";

import GeminiMorningBrief from "@/components/ai/GeminiMorningBrief";

export default function InvestmentsScannerPage() {
	return (
		<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
			<div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-sm overflow-hidden">
				<GeminiMorningBrief defaultShowCopilot />
			</div>
		</div>
	);
}
