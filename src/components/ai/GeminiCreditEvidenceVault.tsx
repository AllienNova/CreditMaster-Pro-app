"use client";

import { useState } from "react";
import { Database, FileSearch, Search, ShieldCheck, Upload } from "lucide-react";
import { gated } from "@/components/ai/GeminiGate";

interface CreditEvidenceData {
	sourceMode: "bureau_pdf" | "physical_mail_photo";
	resolutionUsed: "low" | "high";
	extraction: {
		summary: string;
		bureauOrCollector: string | null;
		postmarkDate: string | null;
		responseDeadlineDate: string | null;
		fcraClockDaysRemaining: number | null;
		accountLast4: string | null;
		detectedAnomalies: string[];
		statutoryAngles: string[];
		recommendedNextStep: string;
	};
	triage: {
		discrepancyType: string;
		discrepancyConfidence: number;
		fcra611ClockTriggered: { probability: number; confidence: number };
		movEscalationCandidate: { probability: number; confidence: number };
		urgency: { score: number; confidence: number };
	} | null;
	vaultRecordId?: string;
}

interface VaultItem {
	id: string;
	title: string;
	modality: string;
	summary: string;
	tags: string[];
	similarity?: number;
}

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

function GeminiCreditEvidenceVault() {
	const [sourceMode, setSourceMode] = useState<
		"bureau_pdf" | "physical_mail_photo"
	>("physical_mail_photo");
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [userNote, setUserNote] = useState("");
	const [indexIntoVault, setIndexIntoVault] = useState(true);
	const [analyzing, setAnalyzing] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [evidence, setEvidence] = useState<CreditEvidenceData | null>(null);

	// Vault search state
	const [vaultQuery, setVaultQuery] = useState("");
	const [searchingVault, setSearchingVault] = useState(false);
	const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);

	const analyzeEvidence = async () => {
		if (!selectedFile) {
			setErrorMsg("Select a 3-bureau PDF or physical mail photo first.");
			return;
		}
		setAnalyzing(true);
		setErrorMsg(null);
		try {
			const base64Data = await fileToBase64(selectedFile);
			const res = await fetch("/api/ai/gemini/credit-evidence", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					sourceMode,
					mimeType: selectedFile.type || "application/pdf",
					base64Data,
					fileName: selectedFile.name,
					userNote: userNote.trim() || undefined,
					indexIntoVault,
				}),
			});

			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: CreditEvidenceData;
			};

			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Failed to analyze credit evidence");
			}

			setEvidence(payload.data);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to analyze credit evidence",
			);
		} finally {
			setAnalyzing(false);
		}
	};

	const searchVault = async () => {
		setSearchingVault(true);
		setErrorMsg(null);
		try {
			const res = await fetch(
				`/api/ai/gemini/vault?q=${encodeURIComponent(vaultQuery.trim())}`,
			);
			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: { mode: "list" | "search"; items: VaultItem[] };
			};
			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Failed to query evidence vault");
			}
			setVaultItems(payload.data.items);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to query evidence vault",
			);
		} finally {
			setSearchingVault(false);
		}
	};

	return (
		<div className="p-6 space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="flex items-center gap-3">
					<div className="w-10 h-10 rounded-xl bg-blue-700 text-white flex items-center justify-center">
						<ShieldCheck className="w-5 h-5" />
					</div>
					<div>
						<h2 className="text-lg font-bold text-gray-900 dark:text-white">
							Dual-Resolution Credit Evidence &amp; Cross-Modal Vault
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Low-token 3-bureau PDF scanning, high-res mail postmark extraction,
							and Gemini Embedding 2 cross-modal evidence retrieval.
						</p>
					</div>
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

			<div className="flex flex-wrap gap-2">
				<button
					type="button"
					onClick={() => setSourceMode("physical_mail_photo")}
					className={`rounded-lg px-3.5 py-2 text-xs font-semibold border ${
						sourceMode === "physical_mail_photo"
							? "bg-blue-700 border-blue-700 text-white"
							: "bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 text-gray-800 dark:text-slate-200"
					}`}
				>
					Physical Mail Photo (High-Res Postmark)
				</button>
				<button
					type="button"
					onClick={() => setSourceMode("bureau_pdf")}
					className={`rounded-lg px-3.5 py-2 text-xs font-semibold border ${
						sourceMode === "bureau_pdf"
							? "bg-blue-700 border-blue-700 text-white"
							: "bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 text-gray-800 dark:text-slate-200"
					}`}
				>
					3-Bureau PDF (Low-Token Scan)
				</button>
			</div>

			<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
				<label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-900/40 p-5 cursor-pointer hover:border-blue-600">
					<Upload className="w-6 h-6 text-blue-600 mb-2" />
					<span className="text-sm font-semibold text-gray-800 dark:text-slate-100 text-center">
						{selectedFile
							? selectedFile.name
							: "Upload bureau PDF or snail-mail photo"}
					</span>
					<input
						type="file"
						accept="application/pdf,image/png,image/jpeg,image/webp"
						onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
						className="sr-only"
					/>
				</label>

				<div className="space-y-3">
					<label
						htmlFor="credit-evidence-note"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200"
					>
						Dispute or timeline note (optional)
					</label>
					<input
						id="credit-evidence-note"
						type="text"
						value={userNote}
						onChange={(e) => setUserNote(e.target.value)}
						placeholder="e.g., Check postmark against 30-day FCRA Section 611 window"
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					/>
					<label className="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-slate-300">
						<input
							type="checkbox"
							checked={indexIntoVault}
							onChange={(e) => setIndexIntoVault(e.target.checked)}
						/>
						Index into personal Cross-Modal Evidence Vault (gemini-embedding-2)
					</label>
					<div>
						<button
							type="button"
							onClick={analyzeEvidence}
							disabled={analyzing || !selectedFile}
							className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white"
						>
							<FileSearch className="w-4 h-4" />
							{analyzing ? "Extracting Evidence..." : "Analyze Credit Evidence"}
						</button>
					</div>
				</div>
			</div>

			{evidence && (
				<div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-5 space-y-3">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h3 className="text-base font-bold text-gray-900 dark:text-white">
							{evidence.extraction.bureauOrCollector || "Evidence Summary"}
						</h3>
						<span className="rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-3 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
							Resolution: {evidence.resolutionUsed}
						</span>
					</div>
					<p className="text-sm text-gray-800 dark:text-slate-100">
						{evidence.extraction.summary}
					</p>
					{evidence.triage && (
						<p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
							Calibrated signal:{" "}
							{evidence.triage.discrepancyType.replace(/_/g, " ")} (
							{Math.round(evidence.triage.discrepancyConfidence * 100)}%
							confidence)
						</p>
					)}
				</div>
			)}

			<div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 space-y-3">
				<h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
					<Database className="w-4 h-4 text-blue-600" />
					Cross-Modal Evidence Vault Search
				</h3>
				<div className="flex gap-2">
					<label htmlFor="vault-search-input" className="sr-only">
						Search cross-modal evidence vault
					</label>
					<input
						id="vault-search-input"
						type="text"
						value={vaultQuery}
						onChange={(e) => setVaultQuery(e.target.value)}
						placeholder="Search receipts, postmarks, stall letters, or call notes..."
						className="flex-1 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					/>
					<button
						type="button"
						onClick={searchVault}
						disabled={searchingVault}
						className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 dark:bg-slate-700 hover:bg-gray-800 px-4 py-2 text-sm font-semibold text-white"
					>
						<Search className="w-4 h-4" />
						{searchingVault ? "Searching..." : "Search Vault"}
					</button>
				</div>
				{vaultItems.length > 0 && (
					<div className="space-y-2">
						{vaultItems.map((item) => (
							<div
								key={item.id}
								className="rounded-lg border border-gray-200 dark:border-slate-700 p-3 text-xs"
							>
								<div className="flex items-center justify-between font-semibold text-gray-900 dark:text-white">
									<span>{item.title}</span>
									{typeof item.similarity === "number" && (
										<span className="text-emerald-700 dark:text-emerald-300">
											Match {Math.round(item.similarity * 100)}%
										</span>
									)}
								</div>
								<p className="text-gray-600 dark:text-slate-300 mt-1">
									{item.summary}
								</p>
							</div>
						))}
					</div>
				)}
			</div>

			<p className="text-xs text-gray-500 dark:text-slate-400">
				Educational credit-evidence organization only—not legal or credit-repair
				advice. Review all dates and letters before sending.
			</p>
		</div>
	);
}

export default gated(GeminiCreditEvidenceVault, "documents");
