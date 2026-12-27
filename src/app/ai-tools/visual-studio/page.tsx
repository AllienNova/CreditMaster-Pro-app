"use client";

import GeminiVisualStudio from "@/components/ai/GeminiVisualStudio";

export default function AIToolsVisualStudioPage() {
	return (
		<div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
			<div className="max-w-6xl mx-auto px-4">
				<div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-sm overflow-hidden">
					<GeminiVisualStudio />
				</div>
			</div>
		</div>
	);
}
