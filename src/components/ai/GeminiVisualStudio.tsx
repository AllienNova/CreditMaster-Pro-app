"use client";

import { useState } from "react";
import { Download, Image as ImageIcon, Layers, Sparkles } from "lucide-react";
import { gated } from "@/components/ai/GeminiGate";

type VisualPreset = "goal_poster" | "svg_infographic" | "milestone_badge";
type VisualAspectRatio = "1:1" | "3:4" | "4:3" | "16:9" | "9:16";
type VisualImageSize = "1K" | "2K" | "4K";

interface VisualResponseData {
	preset: VisualPreset;
	model: string;
	imageBase64: string | null;
	imageMimeType: string;
	svgMarkup: string | null;
	caption: string;
	aspectRatio: VisualAspectRatio;
	imageSize: VisualImageSize;
	disclaimer: string;
}

function fileToBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const res = typeof reader.result === "string" ? reader.result : "";
			resolve(res.replace(/^data:[^;]+;base64,/, ""));
		};
		reader.onerror = () => reject(new Error("Could not read reference image"));
		reader.readAsDataURL(file);
	});
}

function GeminiVisualStudio({
	defaultPrompt = "Debt-Free Milestone Roadmap: Emergency Fund -> High-APR Payoff -> 760+ Credit Health -> Index Investing",
}: {
	defaultPrompt?: string;
}) {
	const [preset, setPreset] = useState<VisualPreset>("goal_poster");
	const [prompt, setPrompt] = useState(defaultPrompt);
	const [aspectRatio, setAspectRatio] = useState<VisualAspectRatio>("3:4");
	const [imageSize, setImageSize] = useState<VisualImageSize>("2K");
	const [refFiles, setRefFiles] = useState<File[]>([]);
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [result, setResult] = useState<VisualResponseData | null>(null);

	const generateVisual = async () => {
		if (prompt.trim().length < 3) {
			setErrorMsg("Describe the visual you want to generate.");
			return;
		}
		setLoading(true);
		setErrorMsg(null);

		try {
			const referenceImages: Array<{
				mimeType: "image/png" | "image/jpeg" | "image/webp";
				base64Data: string;
			}> = [];

			for (const file of refFiles.slice(0, 4)) {
				const mime = file.type as "image/png" | "image/jpeg" | "image/webp";
				if (
					mime === "image/png" ||
					mime === "image/jpeg" ||
					mime === "image/webp"
				) {
					const base64Data = await fileToBase64(file);
					referenceImages.push({ mimeType: mime, base64Data });
				}
			}

			const res = await fetch("/api/ai/gemini/visual-studio", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					preset,
					prompt: prompt.trim(),
					aspectRatio,
					imageSize,
					referenceImages:
						referenceImages.length > 0 ? referenceImages : undefined,
				}),
			});

			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: VisualResponseData;
			};

			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Failed to generate visual asset");
			}

			setResult(payload.data);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to generate visual asset",
			);
		} finally {
			setLoading(false);
		}
	};

	const imageUrl =
		result?.imageBase64
			? `data:${result.imageMimeType};base64,${result.imageBase64}`
			: null;
	const svgUrl = result?.svgMarkup
		? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svgMarkup)}`
		: null;

	return (
		<div className="p-6 space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="flex items-center gap-3">
					<div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
						<Layers className="w-5 h-5" />
					</div>
					<div>
						<h2 className="text-lg font-bold text-gray-900 dark:text-white">
							Financial Roadmap &amp; Milestone Visual Studio
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							2K/4K goal posters, editable layered SVGs, and transparent PNG
							milestone badges powered by Nano Banana 3.
						</p>
					</div>
				</div>
				<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-3 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
					<Sparkles className="w-3.5 h-3.5" />
					gemini-nano-banana-3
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

			<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
				<div>
					<label
						htmlFor="visual-preset"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
					>
						Asset preset
					</label>
					<select
						id="visual-preset"
						value={preset}
						onChange={(e) => {
							const next = e.target.value as VisualPreset;
							setPreset(next);
							if (next === "milestone_badge") setAspectRatio("1:1");
							if (next === "svg_infographic") setAspectRatio("16:9");
							if (next === "goal_poster") setAspectRatio("3:4");
						}}
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					>
						<option value="goal_poster">Goal Poster (2K/4K PNG)</option>
						<option value="svg_infographic">
							Editable Layered SVG Infographic
						</option>
						<option value="milestone_badge">
							Transparent PNG Milestone Badge
						</option>
					</select>
				</div>

				<div>
					<label
						htmlFor="visual-aspect"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
					>
						Aspect ratio
					</label>
					<select
						id="visual-aspect"
						value={aspectRatio}
						disabled={preset === "milestone_badge"}
						onChange={(e) =>
							setAspectRatio(e.target.value as VisualAspectRatio)
						}
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white disabled:opacity-60"
					>
						<option value="3:4">3:4 (Poster)</option>
						<option value="16:9">16:9 (Widescreen)</option>
						<option value="1:1">1:1 (Square / Badge)</option>
						<option value="4:3">4:3 (Slide)</option>
						<option value="9:16">9:16 (Mobile)</option>
					</select>
				</div>

				<div>
					<label
						htmlFor="visual-size"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
					>
						Resolution
					</label>
					<select
						id="visual-size"
						value={imageSize}
						onChange={(e) => setImageSize(e.target.value as VisualImageSize)}
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					>
						<option value="1K">1K</option>
						<option value="2K">2K (Recommended)</option>
						<option value="4K">4K (Print)</option>
					</select>
				</div>
			</div>

			<div>
				<label
					htmlFor="visual-prompt"
					className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
				>
					Visual design prompt
				</label>
				<textarea
					id="visual-prompt"
					rows={2}
					value={prompt}
					onChange={(e) => setPrompt(e.target.value)}
					className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
				/>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-4">
				<label className="text-sm text-gray-700 dark:text-slate-300 flex items-center gap-2">
					<span>Reference images (up to 4, optional):</span>
					<input
						type="file"
						multiple
						accept="image/png,image/jpeg,image/webp"
						onChange={(e) =>
							setRefFiles(Array.from(e.target.files ?? []).slice(0, 4))
						}
						className="text-xs text-gray-600 dark:text-slate-300"
					/>
				</label>

				<button
					type="button"
					onClick={generateVisual}
					disabled={loading || prompt.trim().length < 3}
					className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
				>
					<ImageIcon className="w-4 h-4" />
					{loading ? "Rendering Asset..." : "Generate Visual Asset"}
				</button>
			</div>

			{result && (
				<div className="space-y-4 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<p className="text-sm font-medium text-gray-800 dark:text-slate-100">
							{result.caption}
						</p>
						<div className="flex flex-wrap gap-2">
							{imageUrl && (
								<a
									href={imageUrl}
									download={`fynvita-${result.preset}.png`}
									className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-gray-800 dark:text-slate-100"
								>
									<Download className="w-3.5 h-3.5" />
									Download PNG
								</a>
							)}
							{svgUrl && (
								<a
									href={svgUrl}
									download="fynvita-roadmap.svg"
									className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white"
								>
									<Download className="w-3.5 h-3.5" />
									Download Layered SVG
								</a>
							)}
						</div>
					</div>

					{imageUrl && (
						<img
							src={imageUrl}
							alt={result.caption}
							className="max-h-[460px] mx-auto rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-950"
						/>
					)}
				</div>
			)}

			<p className="text-xs text-gray-500 dark:text-slate-400">
				Generated visual milestones are educational planning aids only.
			</p>
		</div>
	);
}

export default gated(GeminiVisualStudio);
