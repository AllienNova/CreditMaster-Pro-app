"use client";

import GeminiCallShield from "@/components/ai/GeminiCallShield";
import GeminiCreditEvidenceVault from "@/components/ai/GeminiCreditEvidenceVault";

export default function CreditCallsAndEvidencePage() {
	return (
		<div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
			<div className="max-w-6xl mx-auto px-4 space-y-8">
				<div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-sm overflow-hidden">
					<GeminiCallShield />
				</div>
				<div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-sm overflow-hidden">
					<GeminiCreditEvidenceVault />
				</div>
			</div>
		</div>
	);
}
