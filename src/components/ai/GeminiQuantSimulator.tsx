"use client";

import { useState } from "react";
import { Calculator, Code2, Play, Sparkles, Upload } from "lucide-react";
import { gated } from "@/components/ai/GeminiGate";

type ScenarioType =
	| "debt_payoff"
	| "refinance_breakeven"
	| "retirement_monte_carlo"
	| "credit_utilization"
	| "custom";

interface SimulationResponseData {
	interactionId: string | null;
	scenarioType: ScenarioType;
	answer: string;
	codeBlocks: Array<{ language: string; code: string }>;
	stdoutBlocks: string[];
	charts: Array<{ mimeType: string; base64Data: string }>;
	model: string;
	disclaimer: string;
}

const SCENARIOS: Array<{
	id: ScenarioType;
	label: string;
	samplePrompt: string;
}> = [
	{
		id: "debt_payoff",
		label: "Debt Payoff",
		samplePrompt:
			"Compare avalanche vs snowball on $4,200 at 24.9% APR (min $125) and $7,800 at 17.5% APR (min $190) with $350/mo extra.",
	},
	{
		id: "refinance_breakeven",
		label: "Refinance Breakeven",
		samplePrompt:
			"Mortgage balance $360,000 at 6.875% (26 years left) vs 5.75% 30-year with $5,400 closing costs. Calculate exact breakeven month.",
	},
	{
		id: "retirement_monte_carlo",
		label: "Monte Carlo",
		samplePrompt:
			"Starting balance $125,000, adding $1,400/mo for 22 years with 7% expected return and 14% annual volatility. Show 10th/50th/90th percentiles.",
	},
	{
		id: "credit_utilization",
		label: "AZEO Utilization",
		samplePrompt:
			"Cards: $3,100/$5,000, $1,800/$4,000, $450/$6,000. Optimize a $1,600 lump-sum payment to drop total and per-card utilization below 10%.",
	},
	{
		id: "custom",
		label: "Custom Model",
		samplePrompt:
			"Model a 36-month high-yield emergency fund build from $2,500 to $20,000 at 4.25% APY.",
	},
];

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

function GeminiQuantSimulator() {
	const [scenarioType, setScenarioType] = useState<ScenarioType>("debt_payoff");
	const [prompt, setPrompt] = useState(SCENARIOS[0].samplePrompt);
	const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
	const [previousInteractionId, setPreviousInteractionId] = useState<
		string | null
	>(null);
	const [followUpPrompt, setFollowUpPrompt] = useState("");
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [result, setResult] = useState<SimulationResponseData | null>(null);
	const [showCode, setShowCode] = useState(false);

	const runSimulation = async (targetPrompt: string, chainPrevious: boolean) => {
		if (targetPrompt.trim().length < 5) {
			setErrorMsg("Describe a financial scenario (at least 5 characters).");
			return;
		}
		setLoading(true);
		setErrorMsg(null);

		try {
			let attachment:
				| { mimeType: string; base64Data: string; fileName?: string }
				| undefined;

			if (!chainPrevious && attachmentFile) {
				const base64Data = await fileToBase64(attachmentFile);
				attachment = {
					mimeType: attachmentFile.type || "application/pdf",
					base64Data,
					fileName: attachmentFile.name,
				};
			}

			const res = await fetch("/api/ai/gemini/simulate", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					scenarioType,
					prompt: targetPrompt.trim(),
					previousInteractionId:
						chainPrevious && previousInteractionId
							? previousInteractionId
							: undefined,
					attachment,
				}),
			});

			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: SimulationResponseData;
			};

			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Failed to execute simulation");
			}

			setResult(payload.data);
			setPreviousInteractionId(payload.data.interactionId);
			if (chainPrevious) setFollowUpPrompt("");
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to execute simulation",
			);
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="p-6 space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="flex items-center gap-3">
					<div className="w-10 h-10 rounded-xl bg-blue-700 text-white flex items-center justify-center">
						<Calculator className="w-5 h-5" />
					</div>
					<div>
						<h2 className="text-lg font-bold text-gray-900 dark:text-white">
							Verified Quantitative Financial Simulator
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Sandboxed Python code execution &amp; Matplotlib charts—every number
							is computed rather than estimated.
						</p>
					</div>
				</div>
				<span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 dark:bg-blue-900/40 px-3 py-1 text-xs font-semibold text-blue-800 dark:text-blue-200">
					<Sparkles className="w-3.5 h-3.5" />
					code_execution + HIGH thinking
				</span>
			</div>

			<div className="flex flex-wrap gap-2">
				{SCENARIOS.map((item) => (
					<button
						key={item.id}
						type="button"
						onClick={() => {
							setScenarioType(item.id);
							setPrompt(item.samplePrompt);
						}}
						className={`rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors ${
							scenarioType === item.id
								? "bg-blue-700 border-blue-700 text-white"
								: "bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 text-gray-800 dark:text-slate-200 hover:border-blue-600"
						}`}
					>
						{item.label}
					</button>
				))}
			</div>

			{errorMsg && (
				<div
					role="alert"
					className="rounded-lg border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20 px-4 py-3 text-sm text-red-800 dark:text-red-200"
				>
					{errorMsg}
				</div>
			)}

			<div>
				<label
					htmlFor="quant-scenario-prompt"
					className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
				>
					Scenario parameters or question
				</label>
				<textarea
					id="quant-scenario-prompt"
					rows={3}
					value={prompt}
					onChange={(e) => setPrompt(e.target.value)}
					className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
				/>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-4">
				<label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-slate-300">
					<Upload className="w-4 h-4 text-blue-600" />
					<span>Attach Loan Estimate / CSV / Statement (optional):</span>
					<input
						type="file"
						accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.xlsx,.docx,.pptx"
						onChange={(e) => setAttachmentFile(e.target.files?.[0] ?? null)}
						className="text-xs text-gray-600 dark:text-slate-300"
					/>
				</label>

				<button
					type="button"
					onClick={() => runSimulation(prompt, false)}
					disabled={loading || prompt.trim().length < 5}
					className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
				>
					<Play className="w-4 h-4" />
					{loading ? "Running Python Sandbox..." : "Run Verified Simulation"}
				</button>
			</div>

			{result && (
				<div className="space-y-4 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h3 className="text-base font-bold text-gray-900 dark:text-white">
							Verified Output
						</h3>
						{(result.codeBlocks.length > 0 || result.stdoutBlocks.length > 0) && (
							<button
								type="button"
								onClick={() => setShowCode((prev) => !prev)}
								className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-gray-800 dark:text-slate-100"
							>
								<Code2 className="w-3.5 h-3.5" />
								{showCode ? "Hide Executed Math" : "Inspect Python & Stdout"}
							</button>
						)}
					</div>

					<p className="text-sm text-gray-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
						{result.answer}
					</p>

					{result.charts.length > 0 && (
						<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
							{result.charts.map((chart, idx) => (
								<img
									key={`chart-${idx}`}
									src={`data:${chart.mimeType};base64,${chart.base64Data}`}
									alt={`Simulation chart ${idx + 1}`}
									className="w-full rounded-lg border border-gray-200 dark:border-slate-700 bg-slate-950"
								/>
							))}
						</div>
					)}

					{showCode && (
						<div className="space-y-3">
							{result.codeBlocks.map((block, idx) => (
								<pre
									key={`code-${idx}`}
									className="overflow-x-auto rounded-lg bg-slate-950 text-emerald-300 p-3 text-xs"
								>
									<code>{block.code}</code>
								</pre>
							))}
							{result.stdoutBlocks.map((out, idx) => (
								<pre
									key={`stdout-${idx}`}
									className="overflow-x-auto rounded-lg bg-slate-900 text-slate-100 p-3 text-xs"
								>
									<code>{out}</code>
								</pre>
							))}
						</div>
					)}

					<form
						onSubmit={(e) => {
							e.preventDefault();
							runSimulation(followUpPrompt, true);
						}}
						className="flex gap-2 pt-2 border-t border-gray-200 dark:border-slate-700"
					>
						<label htmlFor="quant-followup" className="sr-only">
							Adjust simulation scenario
						</label>
						<input
							id="quant-followup"
							type="text"
							value={followUpPrompt}
							onChange={(e) => setFollowUpPrompt(e.target.value)}
							placeholder="Follow-up (e.g., What if I add $150 more per month?)"
							className="flex-1 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
						/>
						<button
							type="submit"
							disabled={loading || followUpPrompt.trim().length < 5}
							className="rounded-lg bg-gray-900 dark:bg-slate-700 hover:bg-gray-800 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white"
						>
							Recalculate
						</button>
					</form>
				</div>
			)}

			<p className="text-xs text-gray-500 dark:text-slate-400">
				Educational quantitative modeling only—not personalized investment, tax,
				or legal advice.
			</p>
		</div>
	);
}

export default gated(GeminiQuantSimulator);
