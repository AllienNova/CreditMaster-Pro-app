"use client";

import GeminiQuantSimulator from "@/components/ai/GeminiQuantSimulator";

export default function AIToolsSimulatorPage() {
	return (
		<div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
			<div className="max-w-6xl mx-auto px-4">
				<div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-sm overflow-hidden">
					<GeminiQuantSimulator />
				</div>
			</div>
		</div>
	);
}
