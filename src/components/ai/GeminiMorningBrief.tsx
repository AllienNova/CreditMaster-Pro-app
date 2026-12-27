"use client";

import { useState } from "react";
import {
	ExternalLink,
	LineChart,
	MonitorUp,
	Sparkles,
	Upload,
} from "lucide-react";
import GeminiLiveCoach from "./GeminiLiveCoach";
import { gated } from "@/components/ai/GeminiGate";

interface MorningBriefResponseData {
	tickers: string[];
	model: string;
	summary: string;
	catalysts: string;
	citations: Array<{ title: string; url: string }>;
	codeBlocks: Array<{ language: string; code: string }>;
	stdoutBlocks: string[];
	charts: Array<{ mimeType: string; base64Data: string }>;
	triage: {
		volatilityRegime: string;
		regimeConfidence: number;
		materialCatalystDetected: { probability: number; confidence: number };
		multiDocumentConflict: { probability: number; confidence: number };
		attentionUrgency: { score: number; confidence: number };
	} | null;
	triageWarning?: string;
}

function fileToBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const res = typeof reader.result === "string" ? reader.result : "";
			resolve(res.replace(/^data:[^;]+;base64,/, ""));
		};
		reader.onerror = () => reject(new Error("Could not read attachment"));
		reader.readAsDataURL(file);
	});
}

function inferAttachmentKind(
	file: File,
): "csv" | "document" | "image" | "video" {
	if (file.type.startsWith("video/")) return "video";
	if (file.type.startsWith("image/")) return "image";
	if (file.type === "text/csv" || file.name.toLowerCase().endsWith(".csv")) {
		return "csv";
	}
	return "document";
}

function GeminiMorningBrief({
	defaultShowCopilot = false,
}: {
	defaultShowCopilot?: boolean;
}) {
	const [tickersText, setTickersText] = useState("SPY, AAPL, MSFT");
	const [focusPrompt, setFocusPrompt] = useState("");
	const [escalateToCarbon, setEscalateToCarbon] = useState(false);
	const [files, setFiles] = useState<File[]>([]);
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [brief, setBrief] = useState<MorningBriefResponseData | null>(null);
	const [showCopilot, setShowCopilot] = useState(defaultShowCopilot);

	const runMorningBrief = async () => {
		const tickers = tickersText
			.split(/[,\s]+/)
			.map((t) => t.trim().toUpperCase())
			.filter(Boolean)
			.slice(0, 10);

		if (tickers.length === 0) {
			setErrorMsg("Enter at least one ticker symbol.");
			return;
		}
		setLoading(true);
		setErrorMsg(null);

		try {
			const attachments: Array<{
				kind: "csv" | "document" | "image" | "video";
				mimeType: string;
				base64Data: string;
				fileName?: string;
			}> = [];

			for (const f of files.slice(0, 3)) {
				const base64Data = await fileToBase64(f);
				attachments.push({
					kind: inferAttachmentKind(f),
					mimeType: f.type || "application/octet-stream",
					base64Data,
					fileName: f.name,
				});
			}

			const res = await fetch("/api/ai/gemini/morning-brief", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					tickers,
					focusPrompt: focusPrompt.trim() || undefined,
					escalateToCarbon,
					attachments: attachments.length > 0 ? attachments : undefined,
				}),
			});

			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: MorningBriefResponseData;
			};

			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Failed to generate morning brief");
			}

			setBrief(payload.data);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to generate morning brief",
			);
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="p-6 space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="flex items-center gap-3">
					<div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
						<LineChart className="w-5 h-5" />
					</div>
					<div>
						<h2 className="text-lg font-bold text-gray-900 dark:text-white">
							Multimodal Morning Instrument Brief &amp; Scanner
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Analyze OHLCV CSVs, 10-Q/8-K PDFs, decks, chart screenshots, and
							earnings clips with Python verification &amp; Google Search.
						</p>
					</div>
				</div>
				<button
					type="button"
					onClick={() => setShowCopilot((prev) => !prev)}
					className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
				>
					<MonitorUp className="w-4 h-4" />
					{showCopilot ? "Hide Live Screen Co-Pilot" : "Launch Live Screen Co-Pilot"}
				</button>
			</div>

			{errorMsg && (
				<div
					role="alert"
					className="rounded-lg border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20 px-4 py-3 text-sm text-red-800 dark:text-red-200"
				>
					{errorMsg}
				</div>
			)}

			<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
				<div>
					<label
						htmlFor="morning-tickers"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
					>
						Tickers (comma-separated)
					</label>
					<input
						id="morning-tickers"
						type="text"
						value={tickersText}
						onChange={(e) => setTickersText(e.target.value)}
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					/>
				</div>
				<div>
					<label
						htmlFor="morning-focus"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
					>
						Research focus (optional)
					</label>
					<input
						id="morning-focus"
						type="text"
						value={focusPrompt}
						onChange={(e) => setFocusPrompt(e.target.value)}
						placeholder="e.g., Implied volatility ahead of earnings & support regimes"
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					/>
				</div>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex flex-wrap items-center gap-4">
					<label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-slate-300">
						<Upload className="w-4 h-4 text-emerald-700" />
						<span>Attach CSV, PDF, PPTX/XLSX, Chart PNG, or Video:</span>
						<input
							type="file"
							multiple
							accept=".csv,.pdf,.xlsx,.docx,.pptx,image/*,video/mp4,video/webm"
							onChange={(e) =>
								setFiles(Array.from(e.target.files ?? []).slice(0, 3))
							}
							className="text-xs text-gray-600 dark:text-slate-300"
						/>
					</label>

					<label className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 dark:text-slate-300">
						<input
							type="checkbox"
							checked={escalateToCarbon}
							onChange={(e) => setEscalateToCarbon(e.target.checked)}
							className="rounded border-gray-300"
						/>
						Escalate to Gemini 4 Carbon
					</label>
				</div>

				<button
					type="button"
					onClick={runMorningBrief}
					disabled={loading}
					className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white"
				>
					<Sparkles className="w-4 h-4" />
					{loading ? "Analyzing Catalysts..." : "Generate Morning Brief"}
				</button>
			</div>

			{brief && (
				<div className="space-y-4 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h3 className="text-base font-bold text-gray-900 dark:text-white">
							Morning Brief: {brief.tickers.join(", ")}
						</h3>
						{brief.triage && (
							<span className="rounded-full bg-blue-100 dark:bg-blue-900/40 px-3 py-1 text-xs font-semibold text-blue-800 dark:text-blue-200">
								Regime: {brief.triage.volatilityRegime.replace(/_/g, " ")} (
								{Math.round(brief.triage.regimeConfidence * 100)}%)
							</span>
						)}
					</div>

					<p className="text-sm text-gray-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
						{brief.summary}
					</p>

					{brief.catalysts && (
						<div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
							<h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
								Pre-Market &amp; Macro Catalysts
							</h4>
							<p className="text-sm text-gray-800 dark:text-slate-100 whitespace-pre-wrap">
								{brief.catalysts}
							</p>
						</div>
					)}

					{brief.charts.length > 0 && (
						<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
							{brief.charts.map((chart, idx) => (
								<img
									key={`brief-chart-${idx}`}
									src={`data:${chart.mimeType};base64,${chart.base64Data}`}
									alt={`Quant chart ${idx + 1}`}
									className="w-full rounded-lg border border-gray-200 dark:border-slate-700 bg-slate-950"
								/>
							))}
						</div>
					)}

					{brief.citations.length > 0 && (
						<div className="flex flex-wrap gap-2">
							{brief.citations.map((cite) => (
								<a
									key={cite.url}
									href={cite.url}
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex items-center gap-1 rounded-full border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1 text-xs text-blue-700 dark:text-blue-300 hover:underline"
								>
									{cite.title}
									<ExternalLink className="w-3 h-3" />
								</a>
							))}
						</div>
					)}
				</div>
			)}

			{showCopilot && (
				<div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-800 overflow-hidden">
					<GeminiLiveCoach
						mode="screen_copilot"
						focusArea={tickersText || "equity chart and risk scenarios"}
						initialContext={brief?.summary?.slice(0, 450)}
					/>
				</div>
			)}

			<p className="text-xs text-gray-500 dark:text-slate-400">
				Informational, probabilistic scenario analysis only—not personalized
				investment advice or buy/sell recommendations.
			</p>
		</div>
	);
}

export default gated(GeminiMorningBrief);
