"use client";

import { useState } from "react";
import { Download, Headphones, Mic, Radio, Sparkles } from "lucide-react";
import GeminiLiveCoach from "./GeminiLiveCoach";
import { gated } from "@/components/ai/GeminiGate";

interface PodcastTurn {
	speaker: "Maya" | "Devon";
	style: string;
	text: string;
	estimatedSeconds: number;
}

interface PodcastResponseData {
	title: string;
	summary: string;
	turns: PodcastTurn[];
	audioBase64: string;
	audioMimeType: string;
	totalDurationSeconds: number;
	bargeInContext: string;
	scriptModel: string;
	ttsModel: string;
	disclaimer: string;
}

function fileToBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const res = typeof reader.result === "string" ? reader.result : "";
			resolve(res.replace(/^data:[^;]+;base64,/, ""));
		};
		reader.onerror = () => reject(new Error("Could not read chart image"));
		reader.readAsDataURL(file);
	});
}

function GeminiPodcastStudio({
	defaultTopic = "Weekly Credit & Cash Flow Briefing",
	defaultContext = "",
}: {
	defaultTopic?: string;
	defaultContext?: string;
}) {
	const [topic, setTopic] = useState(defaultTopic);
	const [financialContext, setFinancialContext] = useState(defaultContext);
	const [tone, setTone] = useState<
		"conversational" | "analytical" | "encouraging"
	>("conversational");
	const [chartFile, setChartFile] = useState<File | null>(null);
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [podcast, setPodcast] = useState<PodcastResponseData | null>(null);
	const [showLiveBargeIn, setShowLiveBargeIn] = useState(false);

	const generateEpisode = async () => {
		if (topic.trim().length < 3) {
			setErrorMsg("Enter a briefing topic (at least 3 characters).");
			return;
		}
		setLoading(true);
		setErrorMsg(null);
		setShowLiveBargeIn(false);

		try {
			let chartImage:
				| {
						mimeType: "image/png" | "image/jpeg" | "image/webp";
						base64Data: string;
				  }
				| undefined;

			if (chartFile) {
				const mime = chartFile.type as
					| "image/png"
					| "image/jpeg"
					| "image/webp";
				if (
					mime === "image/png" ||
					mime === "image/jpeg" ||
					mime === "image/webp"
				) {
					const base64Data = await fileToBase64(chartFile);
					chartImage = { mimeType: mime, base64Data };
				}
			}

			const res = await fetch("/api/ai/gemini/podcast", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					topic: topic.trim(),
					financialContext: financialContext.trim() || undefined,
					tone,
					chartImage,
				}),
			});

			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: PodcastResponseData;
			};

			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Failed to generate podcast briefing");
			}

			setPodcast(payload.data);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to generate podcast",
			);
		} finally {
			setLoading(false);
		}
	};

	const audioDataUrl = podcast
		? `data:${podcast.audioMimeType};base64,${podcast.audioBase64}`
		: null;

	return (
		<div className="p-6 space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="flex items-center gap-3">
					<div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
						<Headphones className="w-5 h-5" />
					</div>
					<div>
						<h2 className="text-lg font-bold text-gray-900 dark:text-white">
							AI Financial Podcast &amp; Live Co-Host
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Two-host spoken WAV briefing (Gemini 3.8 Flash TTS) with optional
							chart narration &amp; Live barge-in Q&amp;A.
						</p>
					</div>
				</div>
				<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-3 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
					<Sparkles className="w-3.5 h-3.5" />
					gemini-3.8-flash-tts
				</span>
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
						htmlFor="podcast-topic"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
					>
						Briefing topic
					</label>
					<input
						id="podcast-topic"
						type="text"
						value={topic}
						onChange={(e) => setTopic(e.target.value)}
						placeholder="e.g., Weekly credit score factors and debt payoff strategy"
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					/>
				</div>
				<div>
					<label
						htmlFor="podcast-tone"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
					>
						Host tone
					</label>
					<select
						id="podcast-tone"
						value={tone}
						onChange={(e) =>
							setTone(
								e.target.value as
									| "conversational"
									| "analytical"
									| "encouraging",
							)
						}
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					>
						<option value="conversational">Conversational</option>
						<option value="analytical">Analytical</option>
						<option value="encouraging">Encouraging</option>
					</select>
				</div>
			</div>

			<div>
				<label
					htmlFor="podcast-context"
					className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
				>
					Financial summary or notes to cover (optional)
				</label>
				<textarea
					id="podcast-context"
					rows={3}
					value={financialContext}
					onChange={(e) => setFinancialContext(e.target.value)}
					placeholder="Paste key numbers, spending categories, or goals to discuss..."
					className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
				/>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-4">
				<label className="text-sm text-gray-700 dark:text-slate-300 flex items-center gap-2">
					<span>Attach chart PNG for visual narration (optional):</span>
					<input
						type="file"
						accept="image/png,image/jpeg,image/webp"
						onChange={(e) => setChartFile(e.target.files?.[0] ?? null)}
						className="text-xs text-gray-600 dark:text-slate-300"
					/>
				</label>

				<button
					type="button"
					onClick={generateEpisode}
					disabled={loading || topic.trim().length < 3}
					className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
				>
					<Radio className="w-4 h-4" />
					{loading ? "Synthesizing Podcast..." : "Generate 2-Host Audio"}
				</button>
			</div>

			{podcast && (
				<div className="space-y-4 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-5">
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div>
							<h3 className="text-base font-bold text-gray-900 dark:text-white">
								{podcast.title}
							</h3>
							<p className="text-sm text-gray-600 dark:text-slate-300 mt-1">
								{podcast.summary} (~{podcast.totalDurationSeconds}s)
							</p>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							{audioDataUrl && (
								<a
									href={audioDataUrl}
									download="fynvita-briefing.wav"
									className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-gray-800 dark:text-slate-100 hover:bg-gray-50"
								>
									<Download className="w-3.5 h-3.5" />
									Download WAV
								</a>
							)}
							<button
								type="button"
								onClick={() => setShowLiveBargeIn((prev) => !prev)}
								className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white"
							>
								<Mic className="w-3.5 h-3.5" />
								{showLiveBargeIn
									? "Hide Live Co-Host"
									: "Interrupt & Ask Live"}
							</button>
						</div>
					</div>

					{audioDataUrl && (
						<audio controls src={audioDataUrl} className="w-full" />
					)}

					<div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
						{podcast.turns.map((turn, idx) => (
							<div
								key={`${turn.speaker}-${idx}`}
								className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-sm"
							>
								<div className="flex items-center justify-between text-xs mb-1">
									<span
										className={`font-bold ${
											turn.speaker === "Maya"
												? "text-emerald-700 dark:text-emerald-300"
												: "text-blue-700 dark:text-blue-300"
										}`}
									>
										{turn.speaker} ({turn.style})
									</span>
									<span className="text-gray-500 dark:text-slate-400">
										~{turn.estimatedSeconds}s
									</span>
								</div>
								<p className="text-gray-800 dark:text-slate-100">{turn.text}</p>
							</div>
						))}
					</div>

					{showLiveBargeIn && (
						<div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-800 overflow-hidden">
							<GeminiLiveCoach
								title="Live Episode Barge-In Co-Host"
								focusArea={podcast.title}
								initialContext={podcast.bargeInContext}
							/>
						</div>
					)}
				</div>
			)}

			<p className="text-xs text-gray-500 dark:text-slate-400">
				Educational audio briefing only, not personalized financial, legal, or
				tax advice.
			</p>
		</div>
	);
}

export default gated(GeminiPodcastStudio);
