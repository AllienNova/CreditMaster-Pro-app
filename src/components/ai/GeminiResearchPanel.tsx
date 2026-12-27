"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Globe, Search, Sparkles } from "lucide-react";
import { gated } from "@/components/ai/GeminiGate";

interface Citation {
	title: string;
	url: string;
}

interface ResearchTurn {
	id: string;
	query: string;
	answer: string;
	citations: Citation[];
	mode: "grounded" | "deep";
	status?: string;
}

const SAMPLE_QUERIES = [
	"What are the current IRS IRA and Roth contribution limits for 2026?",
	"Compare federal PSLF qualifying payment rules vs IDR recertification deadlines.",
	"What should I check before disputing a paid medical collection under FCRA?",
];

function GeminiResearchPanel({
	focusArea = "personal finance",
}: {
	focusArea?: string;
}) {
	const [query, setQuery] = useState("");
	const [mode, setMode] = useState<"grounded" | "deep">("grounded");
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [lastInteractionId, setLastInteractionId] = useState<string | null>(
		null,
	);
	const [turns, setTurns] = useState<ResearchTurn[]>([]);
	const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

	useEffect(() => {
		return () => {
			if (pollTimerRef.current) clearInterval(pollTimerRef.current);
		};
	}, []);

	const pollDeepResearch = (interactionId: string, originalQuery: string) => {
		if (pollTimerRef.current) clearInterval(pollTimerRef.current);
		pollTimerRef.current = setInterval(async () => {
			try {
				const res = await fetch(
					`/api/ai/gemini/research/${encodeURIComponent(interactionId)}`,
				);
				const payload = (await res.json()) as {
					success: boolean;
					data?: {
						status: string;
						report: string | null;
						citations: Citation[];
					};
				};
				if (!res.ok || !payload.success || !payload.data) return;

				const { status, report, citations } = payload.data;
				if (status === "completed") {
					if (pollTimerRef.current) clearInterval(pollTimerRef.current);
					setLoading(false);
					setTurns((prev) =>
						prev.map((t) =>
							t.id === interactionId
								? {
										...t,
										status: "completed",
										answer: report || "Research completed.",
										citations,
									}
								: t,
						),
					);
				} else if (status === "failed" || status === "cancelled") {
					if (pollTimerRef.current) clearInterval(pollTimerRef.current);
					setLoading(false);
					setErrorMsg(`Deep research ${status} for "${originalQuery}".`);
				}
			} catch {
				// continue polling until settled
			}
		}, 4000);
	};

	const runResearch = async (inputQuery?: string) => {
		const targetQuery = (inputQuery ?? query).trim();
		if (targetQuery.length < 3) {
			setErrorMsg("Enter a research question (at least 3 characters).");
			return;
		}
		setLoading(true);
		setErrorMsg(null);

		try {
			const res = await fetch("/api/ai/gemini/research", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					query: targetQuery,
					mode,
					previousInteractionId:
						mode === "grounded" ? lastInteractionId || undefined : undefined,
					focusArea,
				}),
			});
			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: {
					mode: "grounded" | "deep";
					interactionId: string;
					answer?: string;
					report?: string | null;
					status?: string;
					citations?: Citation[];
				};
			};

			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Research request failed");
			}

			if (payload.data.mode === "deep") {
				const id = payload.data.interactionId;
				setTurns((prev) => [
					...prev,
					{
						id,
						query: targetQuery,
						answer:
							payload.data?.report ||
							"Deep Research job running in background. Polling for report...",
						citations: payload.data?.citations || [],
						mode: "deep",
						status: payload.data?.status || "in_progress",
					},
				]);
				setQuery("");
				if (payload.data.status !== "completed") {
					pollDeepResearch(id, targetQuery);
				} else {
					setLoading(false);
				}
				return;
			}

			setLastInteractionId(payload.data.interactionId);
			setTurns((prev) => [
				...prev,
				{
					id: payload.data!.interactionId,
					query: targetQuery,
					answer: payload.data!.answer || "",
					citations: payload.data!.citations || [],
					mode: "grounded",
				},
			]);
			setQuery("");
			setLoading(false);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to run financial research",
			);
			setLoading(false);
		}
	};

	return (
		<div className="p-6 space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="flex items-center gap-3">
					<div className="w-10 h-10 rounded-xl bg-gray-900 dark:bg-slate-700 text-white flex items-center justify-center">
						<Globe className="w-5 h-5" />
					</div>
					<div>
						<h2 className="text-lg font-bold text-gray-900 dark:text-white">
							Grounded Financial Research (Gemini 4 + Google Search)
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Verify rates, IRS limits, and federal rules with live web citations
							or launch background Deep Research.
						</p>
					</div>
				</div>

				<div className="inline-flex rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 p-1">
					<button
						type="button"
						onClick={() => setMode("grounded")}
						className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
							mode === "grounded"
								? "bg-emerald-700 text-white"
								: "text-gray-700 dark:text-slate-300"
						}`}
					>
						Fast Grounded
					</button>
					<button
						type="button"
						onClick={() => setMode("deep")}
						className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
							mode === "deep"
								? "bg-emerald-700 text-white"
								: "text-gray-700 dark:text-slate-300"
						}`}
					>
						Deep Research Agent
					</button>
				</div>
			</div>

			<div className="flex flex-wrap gap-2">
				{SAMPLE_QUERIES.map((q) => (
					<button
						key={q}
						type="button"
						onClick={() => runResearch(q)}
						className="rounded-full border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/60 px-3 py-1.5 text-xs text-gray-700 dark:text-slate-200 hover:border-emerald-600"
					>
						{q}
					</button>
				))}
			</div>

			<form
				onSubmit={(e) => {
					e.preventDefault();
					runResearch();
				}}
				className="flex flex-col sm:flex-row gap-2"
			>
				<label htmlFor="gemini-research-query" className="sr-only">
					Financial research query
				</label>
				<input
					id="gemini-research-query"
					type="text"
					value={query}
					onChange={(e) => setQuery(e.target.value)}
					placeholder="Ask a current-rules, tax-limit, or market research question..."
					className="flex-1 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-gray-900 dark:text-white"
				/>
				<button
					type="submit"
					disabled={loading}
					className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white"
				>
					{mode === "deep" ? (
						<Sparkles className="w-4 h-4" />
					) : (
						<Search className="w-4 h-4" />
					)}
					{loading
						? mode === "deep"
							? "Researching..."
							: "Searching..."
						: mode === "deep"
							? "Launch Deep Research"
							: "Search & Ground"}
				</button>
			</form>

			{errorMsg && (
				<div
					role="alert"
					className="rounded-lg border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20 px-4 py-3 text-sm text-red-800 dark:text-red-200"
				>
					{errorMsg}
				</div>
			)}

			<div className="space-y-4">
				{turns.map((turn) => (
					<div
						key={turn.id}
						className="rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/40 p-5 space-y-3"
					>
						<div className="flex items-center justify-between gap-2">
							<p className="text-sm font-bold text-gray-900 dark:text-white">
								{turn.query}
							</p>
							<span className="rounded-full bg-gray-200 dark:bg-slate-700 px-2.5 py-0.5 text-[11px] font-semibold text-gray-800 dark:text-slate-200">
								{turn.mode === "deep"
									? `Deep (${turn.status || "running"})`
									: "Grounded Search"}
							</span>
						</div>
						<p className="text-sm text-gray-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
							{turn.answer}
						</p>
						{turn.citations.length > 0 && (
							<div className="flex flex-wrap gap-2 pt-2 border-t border-gray-200 dark:border-slate-700">
								{turn.citations.map((cite) => (
									<a
										key={cite.url}
										href={cite.url}
										target="_blank"
										rel="noopener noreferrer"
										className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 px-3 py-1 text-xs text-blue-700 dark:text-blue-300 hover:border-blue-500"
									>
										<span>{cite.title}</span>
										<ExternalLink className="w-3 h-3" />
									</a>
								))}
							</div>
						)}
					</div>
				))}
			</div>
		</div>
	);
}

export default gated(GeminiResearchPanel);
