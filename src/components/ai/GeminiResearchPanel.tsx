"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Globe, Search, Sparkles } from "lucide-react";
import { geminiRequest, postGemini } from "@/components/ai/gemini-request";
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

const errorText = (err: unknown) =>
	err instanceof Error ? err.message : "The research could not be completed. Please try again.";

type ResearchMode = ResearchTurn["mode"];

interface ResearchStart {
	mode: ResearchMode;
	interactionId: string;
	answer?: string;
	report?: string | null;
	status?: string;
	citations?: Citation[];
}

interface DeepResearchProgress {
	status: string;
	report: string | null;
	citations: Citation[];
}

const POLL_INTERVAL_MS = 4000;
/** The provider documents deep research as taking up to an hour; most finish within 20 minutes. */
const MAX_POLLS = 300;
/** One failed check can be a dropped connection. Several in a row will not recover alone. */
const MAX_FAILED_POLLS = 3;
const ENDED_STATUSES = new Set(["failed", "cancelled", "incomplete"]);

const DEEP_STATUS_LABELS: Record<string, string> = {
	completed: "Detailed report",
	failed: "Failed",
	cancelled: "Cancelled",
	incomplete: "Not finished",
	unknown: "Lost contact",
};

const turnLabel = (turn: ResearchTurn) =>
	turn.mode === "grounded" ? "Quick answer" : DEEP_STATUS_LABELS[turn.status ?? ""] ?? "In progress";

function GeminiResearchPanel({
	focusArea = "personal finance",
}: {
	focusArea?: string;
}) {
	const [query, setQuery] = useState("");
	const [mode, setMode] = useState<ResearchMode>("grounded");
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [lastInteractionId, setLastInteractionId] = useState<string | null>(null);
	const [turns, setTurns] = useState<ResearchTurn[]>([]);
	const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
		};
	}, []);

	const updateTurn = (id: string, change: Partial<ResearchTurn>) =>
		setTurns((prev) => prev.map((turn) => (turn.id === id ? { ...turn, ...change } : turn)));

	const endDeepResearch = (id: string, status: string, message: string) => {
		updateTurn(id, { status, answer: message });
		setErrorMsg(message);
		setLoading(false);
	};

	/** Returns true once the job has reached an end, good or bad. */
	const applyProgress = (id: string, progress: DeepResearchProgress): boolean => {
		if (progress.status === "completed") {
			if (progress.report) {
				updateTurn(id, {
					status: "completed",
					answer: progress.report,
					citations: progress.citations,
				});
				setLoading(false);
			} else {
				endDeepResearch(id, "failed", "The research finished without a report. Please try again.");
			}
			return true;
		}
		if (ENDED_STATUSES.has(progress.status)) {
			endDeepResearch(id, progress.status, "The research did not finish. Please try again.");
			return true;
		}
		return false;
	};

	const pollDeepResearch = (id: string, polls = 1, failures = 0) => {
		pollTimerRef.current = setTimeout(async () => {
			let failed = failures;
			try {
				const progress = await geminiRequest<DeepResearchProgress>(
					`/api/ai/gemini/research/${encodeURIComponent(id)}`,
					"The research could not be checked. Please try again.",
				);
				if (!mountedRef.current || applyProgress(id, progress)) return;
				failed = 0;
			} catch (err) {
				if (!mountedRef.current) return;
				failed += 1;
				if (failed >= MAX_FAILED_POLLS) {
					endDeepResearch(id, "unknown", errorText(err));
					return;
				}
			}
			if (polls >= MAX_POLLS) {
				endDeepResearch(id, "unknown", "The research is taking too long. Please try again later.");
				return;
			}
			pollDeepResearch(id, polls + 1, failed);
		}, POLL_INTERVAL_MS);
	};

	const showStarted = (started: ResearchStart, askedQuery: string) => {
		const isDeep = started.mode === "deep";
		setTurns((prev) => [
			...prev,
			{
				id: started.interactionId,
				query: askedQuery,
				answer: started.answer || (isDeep ? "This can take several minutes. Keep this page open." : ""),
				citations: started.citations ?? [],
				mode: started.mode,
				status: started.status,
			},
		]);
		setQuery("");
		if (!isDeep) {
			setLastInteractionId(started.interactionId);
			setLoading(false);
			return;
		}
		const progress = {
			status: started.status ?? "in_progress",
			report: started.report ?? null,
			citations: started.citations ?? [],
		};
		if (!applyProgress(started.interactionId, progress)) pollDeepResearch(started.interactionId);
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
			const started = await postGemini<ResearchStart>(
				"/api/ai/gemini/research",
				{
					query: targetQuery,
					mode,
					previousInteractionId:
						mode === "grounded" ? lastInteractionId || undefined : undefined,
					focusArea,
				},
				"The research could not be completed. Please try again.",
			);
			if (mountedRef.current) showStarted(started, targetQuery);
		} catch (err) {
			if (!mountedRef.current) return;
			setErrorMsg(errorText(err));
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
							Ask a money question
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Get answers from the web, with links to where they came from. Check
							important figures at the source.
						</p>
					</div>
				</div>

				<div className="inline-flex rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 p-1">
					<button
						type="button"
						aria-pressed={mode === "grounded"}
						disabled={loading}
						onClick={() => setMode("grounded")}
						className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
							mode === "grounded"
								? "bg-emerald-700 text-white"
								: "text-gray-700 dark:text-slate-300"
						}`}
					>
						Quick answer
					</button>
					<button
						type="button"
						aria-pressed={mode === "deep"}
						disabled={loading}
						onClick={() => setMode("deep")}
						className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
							mode === "deep"
								? "bg-emerald-700 text-white"
								: "text-gray-700 dark:text-slate-300"
						}`}
					>
						Detailed report
					</button>
				</div>
			</div>

			<div className="flex flex-wrap gap-2">
				{SAMPLE_QUERIES.map((q) => (
					<button
						key={q}
						type="button"
						disabled={loading}
						onClick={() => runResearch(q)}
						className="rounded-full border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/60 px-3 py-1.5 text-xs text-gray-700 dark:text-slate-200 hover:border-emerald-600 disabled:opacity-50"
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
					placeholder="e.g., what is the 401(k) limit this year?"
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
							? "Working on it…"
							: "Searching…"
						: mode === "deep"
							? "Start report"
							: "Search"}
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

			<div className="space-y-4" aria-live="polite">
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
								{turnLabel(turn)}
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
