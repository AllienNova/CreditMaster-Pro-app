"use client";

import { useState } from "react";
import Link from "next/link";
import { FileSearch, ShieldAlert, Upload, ArrowRight } from "lucide-react";
import { gated } from "@/components/ai/GeminiGate";

interface RoutedAction {
	id: string;
	label: string;
	reason: string;
	href: string;
	priority: "high" | "medium" | "review";
}

interface DocumentAnalysisData {
	extraction: {
		summary: string;
		issuerOrMerchant: string | null;
		documentDate: string | null;
		dueDate: string | null;
		totalAmount: string | null;
		aprPercent: string | null;
		accountLast4: string | null;
		lineItems: Array<{ label: string; amount: string | null }>;
		potentialIssues: string[];
		recommendedNextStep: string;
		educationalDisclaimer: string;
	};
	triage: {
		documentCategory: string;
		categoryConfidence: number;
		containsBillingOrReportingError: {
			probability: number;
			confidence: number;
		};
		fcraDisputeViable: { probability: number; confidence: number };
		taxDeductibleCandidate: { probability: number; confidence: number };
		urgencyLevel: { score: number; confidence: number };
	} | null;
	triageWarning?: string;
	routedActions: RoutedAction[];
}

const ACCEPTED_TYPES = [
	"application/pdf",
	"image/png",
	"image/jpeg",
	"image/webp",
];

function fileToBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const res = typeof reader.result === "string" ? reader.result : "";
			resolve(res.replace(/^data:[^;]+;base64,/, ""));
		};
		reader.onerror = () => reject(new Error("Could not read file"));
		reader.readAsDataURL(file);
	});
}

function Meter({
	label,
	probability,
	confidence,
}: {
	label: string;
	probability: number;
	confidence: number;
}) {
	const pct = Math.round(probability * 100);
	const conf = Math.round(confidence * 100);
	return (
		<div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3">
			<div className="flex items-center justify-between text-xs font-semibold text-gray-800 dark:text-slate-100">
				<span>{label}</span>
				<span className="tabular-nums">{pct}%</span>
			</div>
			<div className="mt-2 h-2 w-full rounded-full bg-gray-100 dark:bg-slate-700 overflow-hidden">
				<div
					className={`h-full rounded-full ${
						pct >= 65
							? "bg-emerald-600"
							: pct >= 35
								? "bg-amber-500"
								: "bg-gray-400"
					}`}
					style={{ width: `${pct}%` }}
				/>
			</div>
			<p className="mt-1 text-[11px] text-gray-500 dark:text-slate-400">
				Model confidence: {conf}%
			</p>
		</div>
	);
}

function GeminiDocumentScanner() {
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [userGoal, setUserGoal] = useState("");
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [result, setResult] = useState<DocumentAnalysisData | null>(null);

	const handleAnalyze = async () => {
		if (!selectedFile) {
			setErrorMsg("Select a PDF, PNG, JPEG, or WebP document first.");
			return;
		}
		if (!ACCEPTED_TYPES.includes(selectedFile.type)) {
			setErrorMsg("Unsupported file type. Upload PDF, PNG, JPEG, or WebP.");
			return;
		}
		setLoading(true);
		setErrorMsg(null);
		try {
			const base64Data = await fileToBase64(selectedFile);
			const res = await fetch("/api/ai/gemini/analyze-document", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					mimeType: selectedFile.type,
					base64Data,
					fileName: selectedFile.name,
					userGoal: userGoal.trim() || undefined,
				}),
			});
			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: DocumentAnalysisData;
			};
			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Document analysis failed");
			}
			setResult(payload.data);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to analyze document",
			);
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="p-6 space-y-6">
			<div className="flex items-start gap-3 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="w-10 h-10 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0">
					<FileSearch className="w-5 h-5" />
				</div>
				<div>
					<h2 className="text-lg font-bold text-gray-900 dark:text-white">
						Multimodal Document Scanner &amp; Calibrated Triage
					</h2>
					<p className="text-sm text-gray-600 dark:text-slate-300">
						Extract figures with Gemini 4 Hydrogen and score dispute, billing, or
						tax relevance with Gemini Decision 1.
					</p>
				</div>
			</div>

			<div className="grid gap-4 md:grid-cols-2">
				<div>
					<label
						htmlFor="gemini-doc-upload"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-2"
					>
						Financial document (PDF, PNG, JPEG, WebP — max 10 MB)
					</label>
					<label
						htmlFor="gemini-doc-upload"
						className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-900/50 p-6 text-center hover:border-emerald-600"
					>
						<Upload className="w-6 h-6 text-emerald-700 dark:text-emerald-400 mb-2" />
						<span className="text-sm font-semibold text-gray-900 dark:text-white">
							{selectedFile ? selectedFile.name : "Choose a document to scan"}
						</span>
						<span className="text-xs text-gray-500 dark:text-slate-400 mt-1">
							Credit letters, collection notices, medical bills, receipts, W-2/1099
						</span>
						<input
							id="gemini-doc-upload"
							type="file"
							accept=".pdf,image/png,image/jpeg,image/webp"
							onChange={(e) => {
								setSelectedFile(e.target.files?.[0] || null);
								setErrorMsg(null);
							}}
							className="sr-only"
						/>
					</label>
				</div>

				<div className="flex flex-col justify-between gap-4">
					<div>
						<label
							htmlFor="gemini-doc-goal"
							className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-2"
						>
							What do you want checked? (optional)
						</label>
						<input
							id="gemini-doc-goal"
							type="text"
							value={userGoal}
							onChange={(e) => setUserGoal(e.target.value)}
							placeholder="e.g., Check for duplicate charges or FCRA dispute grounds"
							className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-gray-900 dark:text-white"
						/>
					</div>

					<button
						type="button"
						onClick={handleAnalyze}
						disabled={loading || !selectedFile}
						className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
					>
						<FileSearch className="w-4 h-4" />
						{loading ? "Extracting & Scoring..." : "Analyze with Gemini 4"}
					</button>
				</div>
			</div>

			{errorMsg && (
				<div
					role="alert"
					className="rounded-lg border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20 px-4 py-3 text-sm text-red-800 dark:text-red-200"
				>
					{errorMsg}
				</div>
			)}

			{result && (
				<div className="space-y-6 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/40 p-5">
					<div>
						<h3 className="text-base font-bold text-gray-900 dark:text-white">
							Extracted Summary
						</h3>
						<p className="mt-1 text-sm text-gray-700 dark:text-slate-200">
							{result.extraction.summary}
						</p>
						<dl className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
							<div className="rounded-lg bg-white dark:bg-slate-800 p-3 border border-gray-200 dark:border-slate-700">
								<dt className="text-gray-500 dark:text-slate-400">Issuer</dt>
								<dd className="font-semibold text-gray-900 dark:text-white mt-0.5">
									{result.extraction.issuerOrMerchant || "—"}
								</dd>
							</div>
							<div className="rounded-lg bg-white dark:bg-slate-800 p-3 border border-gray-200 dark:border-slate-700">
								<dt className="text-gray-500 dark:text-slate-400">Amount</dt>
								<dd className="font-semibold text-gray-900 dark:text-white mt-0.5">
									{result.extraction.totalAmount || "—"}
								</dd>
							</div>
							<div className="rounded-lg bg-white dark:bg-slate-800 p-3 border border-gray-200 dark:border-slate-700">
								<dt className="text-gray-500 dark:text-slate-400">Due Date</dt>
								<dd className="font-semibold text-gray-900 dark:text-white mt-0.5">
									{result.extraction.dueDate || "—"}
								</dd>
							</div>
							<div className="rounded-lg bg-white dark:bg-slate-800 p-3 border border-gray-200 dark:border-slate-700">
								<dt className="text-gray-500 dark:text-slate-400">Account</dt>
								<dd className="font-semibold text-gray-900 dark:text-white mt-0.5">
									{result.extraction.accountLast4
										? `••${result.extraction.accountLast4}`
										: "—"}
								</dd>
							</div>
						</dl>
					</div>

					{result.extraction.potentialIssues.length > 0 && (
						<div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/20 p-4">
							<p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-200">
								<ShieldAlert className="w-4 h-4" />
								Flagged Items to Review
							</p>
							<ul className="mt-2 list-disc list-inside text-sm text-amber-900 dark:text-amber-100 space-y-1">
								{result.extraction.potentialIssues.map((issue) => (
									<li key={issue}>{issue}</li>
								))}
							</ul>
						</div>
					)}

					{result.triage && (
						<div>
							<div className="flex flex-wrap items-center justify-between gap-2 mb-3">
								<h4 className="text-sm font-bold text-gray-900 dark:text-white">
									Calibrated Triage (Gemini Decision 1)
								</h4>
								<span className="rounded-full bg-blue-100 dark:bg-blue-900/40 px-3 py-1 text-xs font-semibold text-blue-800 dark:text-blue-200">
									Category: {result.triage.documentCategory.replace(/_/g, " ")} (
									{Math.round(result.triage.categoryConfidence * 100)}%)
								</span>
							</div>
							<div className="grid gap-3 sm:grid-cols-3">
								<Meter
									label="Billing / Reporting Error"
									probability={
										result.triage.containsBillingOrReportingError.probability
									}
									confidence={
										result.triage.containsBillingOrReportingError.confidence
									}
								/>
								<Meter
									label="FCRA Dispute Signal"
									probability={result.triage.fcraDisputeViable.probability}
									confidence={result.triage.fcraDisputeViable.confidence}
								/>
								<Meter
									label="Tax-Deductible Signal"
									probability={result.triage.taxDeductibleCandidate.probability}
									confidence={result.triage.taxDeductibleCandidate.confidence}
								/>
							</div>
						</div>
					)}

					{result.triageWarning && (
						<p className="text-xs text-amber-700 dark:text-amber-300">
							{result.triageWarning}
						</p>
					)}

					<div>
						<h4 className="text-sm font-bold text-gray-900 dark:text-white mb-2">
							Recommended Next Actions
						</h4>
						<div className="grid gap-3 sm:grid-cols-2">
							{result.routedActions.map((action) => (
								<Link
									key={action.id}
									href={action.href}
									className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3.5 hover:border-emerald-600 transition-colors"
								>
									<div>
										<p className="text-sm font-semibold text-gray-900 dark:text-white">
											{action.label}
										</p>
										<p className="text-xs text-gray-600 dark:text-slate-300 mt-0.5">
											{action.reason}
										</p>
									</div>
									<ArrowRight className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
								</Link>
							))}
						</div>
					</div>

					<p className="text-xs text-gray-500 dark:text-slate-400">
						{result.extraction.educationalDisclaimer}
					</p>
				</div>
			)}
		</div>
	);
}

export default gated(GeminiDocumentScanner, "documents");
