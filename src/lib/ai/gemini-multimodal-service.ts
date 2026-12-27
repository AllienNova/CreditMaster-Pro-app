/**
 * Gemini Any-to-Any Multimodal Service
 *
 * Implements Fynvita's complete 6-suite multimodal Gemini architecture:
 * 1. Morning Stock & Instrument Advisor Agent (`gemini-4-hydrogen` / `gemini-4-carbon`,
 *    `code_execution`, agentic video processing, separate `google_search` + `url_context`,
 *    and `gemini-decision-1` triage)
 * 2. Multimodal Credit Evidence & Cross-Modal Vault (`gemini-4-hydrogen` dual-resolution
 *    PDF/photo analysis + `gemini-decision-1` + `gemini-embedding-2` per-user vector vault)
 * 3. AI Financial Podcast & Live Co-Host (`gemini-4-hydrogen` chart-aware scriptwriting +
 *    `gemini-3.8-flash-tts` multi-speaker `speech_metadata` WAV synthesis)
 * 4. Verified Quantitative Financial Simulator (`gemini-4-hydrogen` + `code_execution`
 *    with stateful `previous_interaction_id` and Matplotlib PNG extraction)
 * 5. Financial Roadmap & Milestone Visual Studio (`gemini-nano-banana-3` on `v1beta`:
 *    2K/4K goal posters, editable `svg_layering` infographics, transparent PNG badges)
 * 6. Batch Call & Portal Shield (`gemini-3.5-transcribe` diarized call transcription,
 *    agentic video portal walkthroughs, and `gemini-decision-1` FDCPA/FCRA signal scoring)
 */

import { GoogleGenAI } from "@google/genai";
import {
	MAX_DOCUMENT_BYTES,
	type GroundedCitation,
	resolveGeminiApiKey,
} from "./gemini-intelligence-service";
import { openInteractionHandle, sealInteractionId } from "@/lib/ai/interaction-handle";
import { logger } from "@/lib/monitoring/logger";

export const MAX_MEDIA_BYTES = 20 * 1024 * 1024; // 20 MB inline API guard

export const STATIC_MULTIMODAL_COMPLIANCE_PREFIX = [
	"You are Fynvita's multimodal financial intelligence engine.",
	"Compliance rules: provide educational, probabilistic analysis only—never legal, tax, credit-repair, or personalized investment advice.",
	"Never promise specific credit score increases or guaranteed returns.",
	"Mask sensitive account numbers to their last 4 digits.",
	"Be precise with extracted figures, dates, and statutory terminology.",
].join(" ");

const DEFAULT_EDUCATIONAL_DISCLAIMER =
	"Fynvita AI provides educational, probabilistic analysis only—not personalized investment, legal, tax, or credit-repair advice. Verify all figures before acting.";

const DEFAULT_STATUTORY_VOCAB = [
	"FCRA",
	"FDCPA",
	"CFPB",
	"Metro 2",
	"DOFD",
	"AZEO",
	"PSLF",
	"IDR",
	"APR",
	"Section 611",
	"Method of Verification",
];

// ============================================================================
// Shared Types & Helpers
// ============================================================================

export interface CodeBlockArtifact {
	language: string;
	code: string;
}

export interface RenderedChartArtifact {
	mimeType: string;
	base64Data: string;
}

export interface MorningBriefAttachment {
	kind: "csv" | "document" | "image" | "video";
	mimeType: string;
	base64Data: string;
	fileName?: string;
}

export interface MorningBriefTriage {
	volatilityRegime: string;
	regimeConfidence: number;
	materialCatalystDetected: { probability: number; confidence: number };
	multiDocumentConflict: { probability: number; confidence: number };
	attentionUrgency: { score: number; confidence: number };
}

export interface MorningInstrumentBriefResult {
	tickers: string[];
	model: "gemini-4-hydrogen" | "gemini-4-carbon";
	summary: string;
	catalysts: string;
	citations: GroundedCitation[];
	codeBlocks: CodeBlockArtifact[];
	stdoutBlocks: string[];
	charts: RenderedChartArtifact[];
	triage: MorningBriefTriage | null;
	triageWarning?: string;
	disclaimer: string;
	generatedAt: string;
}

export type CreditEvidenceSourceMode = "bureau_pdf" | "physical_mail_photo";

export interface CreditEvidenceExtraction {
	summary: string;
	bureauOrCollector: string | null;
	postmarkDate: string | null;
	responseDeadlineDate: string | null;
	fcraClockDaysRemaining: number | null;
	accountLast4: string | null;
	detectedAnomalies: string[];
	statutoryAngles: string[];
	recommendedNextStep: string;
}

export interface CreditEvidenceTriage {
	discrepancyType: string;
	discrepancyConfidence: number;
	fcra611ClockTriggered: { probability: number; confidence: number };
	movEscalationCandidate: { probability: number; confidence: number };
	urgency: { score: number; confidence: number };
}

export interface CreditEvidenceAnalysisResult {
	sourceMode: CreditEvidenceSourceMode;
	resolutionUsed: "low" | "high";
	extraction: CreditEvidenceExtraction;
	triage: CreditEvidenceTriage | null;
	triageWarning?: string;
	vaultRecordId?: string;
	model: string;
	triageModel: string | null;
	disclaimer: string;
	analyzedAt: string;
}

export type VaultModality = "text" | "image" | "document" | "audio" | "video";

export interface VaultArtifactSummary {
	id: string;
	title: string;
	modality: VaultModality;
	summary: string;
	tags: string[];
	createdAt: string;
}

export interface VaultSearchMatch extends VaultArtifactSummary {
	similarity: number;
}

export interface PodcastTurn {
	speaker: "Maya" | "Devon";
	style: string;
	text: string;
	estimatedSeconds: number;
}

export interface FinancialPodcastResult {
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
	generatedAt: string;
}

export type QuantScenarioType =
	| "debt_payoff"
	| "refinance_breakeven"
	| "retirement_monte_carlo"
	| "credit_utilization"
	| "custom";

export interface QuantSimulationResult {
	/** Null when a file was attached: that run is not kept, so it cannot be continued. */
	interactionId: string | null;
	scenarioType: QuantScenarioType;
	answer: string;
	codeBlocks: CodeBlockArtifact[];
	stdoutBlocks: string[];
	charts: RenderedChartArtifact[];
	model: string;
	disclaimer: string;
	simulatedAt: string;
}

export type VisualStudioPreset =
	| "goal_poster"
	| "svg_infographic"
	| "milestone_badge";

export type VisualAspectRatio = "1:1" | "3:4" | "4:3" | "16:9" | "9:16";
export type VisualImageSize = "1K" | "2K" | "4K";

export interface VisualStudioResult {
	preset: VisualStudioPreset;
	model: "gemini-nano-banana-3";
	imageBase64: string | null;
	imageMimeType: string;
	svgMarkup: string | null;
	caption: string;
	aspectRatio: VisualAspectRatio;
	imageSize: VisualImageSize;
	disclaimer: string;
	generatedAt: string;
}

export interface CallExtraction {
	summary: string;
	speakers: string[];
	promisedTerms: string[];
	referenceNumbers: string[];
	keyDates: string[];
	followUpActions: string[];
}

export interface CallShieldTriage {
	callCategory: string;
	categoryConfidence: number;
	possibleFdcpaSignal: { probability: number; confidence: number };
	possibleFcraDisputeSignal: { probability: number; confidence: number };
	hiddenFeeOrMisrepresentation: { probability: number; confidence: number };
	urgency: { score: number; confidence: number };
}

export interface CallOrPortalAnalysisResult {
	mediaKind: "audio" | "video";
	transcript: string;
	extraction: CallExtraction;
	triage: CallShieldTriage | null;
	triageWarning?: string;
	transcriptionModel: string | null;
	analysisModel: string;
	triageModel: string | null;
	disclaimer: string;
	analyzedAt: string;
}

interface StoredVaultRecord extends VaultArtifactSummary {
	userId: string;
	embedding: number[];
}

const MAX_VAULT_USERS = 500;
const MAX_VAULT_ITEMS_PER_USER = 200;
const userVaults = new Map<string, StoredVaultRecord[]>();

export function clearVaultForTest(): void {
	userVaults.clear();
}

function createGeminiClient(
	apiVersion?: "v1" | "v1beta",
	timeoutMs?: number,
): GoogleGenAI {
	const apiKey = resolveGeminiApiKey();
	const httpOptions: { apiVersion?: "v1" | "v1beta"; timeout?: number } = {};
	if (apiVersion) httpOptions.apiVersion = apiVersion;
	if (timeoutMs) httpOptions.timeout = timeoutMs;
	return Object.keys(httpOptions).length > 0
		? new GoogleGenAI({ apiKey, httpOptions })
		: new GoogleGenAI({ apiKey });
}

function stripBase64Prefix(raw: string): string {
	return raw.replace(/^data:[^;]+;base64,/, "").trim();
}

function assertBase64WithinLimit(
	rawBase64: string,
	maxBytes: number,
	label: string,
): string {
	const cleaned = stripBase64Prefix(rawBase64);
	const byteLength = Buffer.byteLength(cleaned, "base64");
	if (byteLength === 0 || byteLength > maxBytes) {
		throw new Error(
			`${label} size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB`,
		);
	}
	return cleaned;
}

function extractCitationsFromSteps(steps: unknown): GroundedCitation[] {
	if (!Array.isArray(steps)) return [];
	const seen = new Set<string>();
	const citations: GroundedCitation[] = [];

	for (const step of steps) {
		if (!step || typeof step !== "object") continue;
		const s = step as {
			type?: string;
			content?: Array<{
				annotations?: Array<{
					type?: string;
					url?: string;
					title?: string;
				}>;
			}>;
		};
		if (s.type !== "model_output" || !Array.isArray(s.content)) continue;
		for (const item of s.content) {
			if (!Array.isArray(item.annotations)) continue;
			for (const ann of item.annotations) {
				if (ann?.type === "url_citation" && ann.url && !seen.has(ann.url)) {
					seen.add(ann.url);
					citations.push({
						title: ann.title?.trim() || ann.url,
						url: ann.url,
					});
				}
			}
		}
	}

	return citations;
}

function extractCodeExecutionArtifacts(steps: unknown): {
	codeBlocks: CodeBlockArtifact[];
	stdoutBlocks: string[];
	charts: RenderedChartArtifact[];
} {
	const codeBlocks: CodeBlockArtifact[] = [];
	const stdoutBlocks: string[] = [];
	const charts: RenderedChartArtifact[] = [];

	if (!Array.isArray(steps)) {
		return { codeBlocks, stdoutBlocks, charts };
	}

	for (const step of steps) {
		if (!step || typeof step !== "object") continue;
		const rec = step as {
			type?: string;
			arguments?: { code?: string; language?: string };
			result?:
				| string
				| Array<{
						type?: string;
						text?: string;
						data?: string;
						mime_type?: string;
				  }>;
			content?: Array<{
				type?: string;
				data?: string;
				mime_type?: string;
			}>;
		};

		if (rec.type === "code_execution_call" && rec.arguments?.code) {
			codeBlocks.push({
				language: rec.arguments.language || "python",
				code: rec.arguments.code,
			});
		} else if (rec.type === "code_execution_result") {
			if (typeof rec.result === "string" && rec.result.trim()) {
				stdoutBlocks.push(rec.result);
			} else if (Array.isArray(rec.result)) {
				for (const part of rec.result) {
					if (part.type === "text" && part.text?.trim()) {
						stdoutBlocks.push(part.text);
					} else if (part.type === "image" && part.data) {
						charts.push({
							mimeType: part.mime_type || "image/png",
							base64Data: part.data,
						});
					}
				}
			}
		} else if (rec.type === "model_output" && Array.isArray(rec.content)) {
			for (const item of rec.content) {
				if (item.type === "image" && item.data) {
					charts.push({
						mimeType: item.mime_type || "image/png",
						base64Data: item.data,
					});
				}
			}
		}
	}

	return { codeBlocks, stdoutBlocks, charts };
}

function cosineSimilarity(a: number[], b: number[]): number {
	const len = Math.min(a.length, b.length);
	if (len === 0) return 0;
	let dot = 0;
	let normA = 0;
	let normB = 0;
	for (let i = 0; i < len; i++) {
		dot += a[i] * b[i];
		normA += a[i] * a[i];
		normB += b[i] * b[i];
	}
	const denom = Math.sqrt(normA) * Math.sqrt(normB);
	return denom === 0 ? 0 : dot / denom;
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
	if (!raw) return fallback;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

// ============================================================================
// Module 1: Multimodal Morning Stock & Instrument Advisor Agent
// ============================================================================

export async function generateMorningInstrumentBrief(params: {
	tickers: string[];
	focusPrompt?: string;
	escalateToCarbon?: boolean;
	attachments?: MorningBriefAttachment[];
	catalystUrls?: string[];
}): Promise<MorningInstrumentBriefResult> {
	const cleanedTickers = params.tickers
		.map((t) => t.trim().toUpperCase())
		.filter(Boolean)
		.slice(0, 10);
	if (cleanedTickers.length === 0) {
		throw new Error("Provide at least one ticker symbol");
	}

	const model: "gemini-4-hydrogen" | "gemini-4-carbon" =
		params.escalateToCarbon ? "gemini-4-carbon" : "gemini-4-hydrogen";

	const v1Client = createGeminiClient();
	const v1betaClient = createGeminiClient("v1beta");

	const inputBlocks: Array<
		| { type: "text"; text: string }
		| {
				type: "document";
				data: string;
				mime_type: string;
				resolution?: "low" | "medium" | "high";
		  }
		| {
				type: "image";
				data: string;
				mime_type: string;
				resolution?: "low" | "medium" | "high";
		  }
		| {
				type: "video";
				data: string;
				mime_type: string;
				processing?: "static" | "agentic";
		  }
	> = [{ type: "text", text: STATIC_MULTIMODAL_COMPLIANCE_PREFIX }];

	let hasVideo = false;
	for (const att of params.attachments ?? []) {
		const cleaned = assertBase64WithinLimit(
			att.base64Data,
			MAX_MEDIA_BYTES,
			att.fileName || att.kind,
		);
		if (att.kind === "video") {
			hasVideo = true;
			inputBlocks.push({
				type: "video",
				data: cleaned,
				mime_type: att.mimeType,
				processing: "agentic",
			});
		} else if (att.kind === "image") {
			inputBlocks.push({
				type: "image",
				data: cleaned,
				mime_type: att.mimeType,
				resolution: "high",
			});
		} else {
			inputBlocks.push({
				type: "document",
				data: cleaned,
				mime_type: att.kind === "csv" ? "text/csv" : att.mimeType,
				resolution: "low",
			});
		}
	}

	const quantPrompt = [
		`Prepare an informational morning market & instrument brief for tickers: ${cleanedTickers.join(", ")}.`,
		params.focusPrompt ? `Analyst focus: ${params.focusPrompt}.` : "",
		"Frame all scenarios probabilistically (10th/50th/90th percentile ranges) and never as personalized buy/sell advice.",
		"If numerical CSV/tabular or price series data is present, use Python code_execution to verify return/volatility statistics and generate a clean dark-mode PNG chart if helpful.",
	]
		.filter(Boolean)
		.join(" ");

	inputBlocks.push({ type: "text", text: quantPrompt });

	const quantInteraction = await v1Client.interactions.create({
		model,
		input: inputBlocks,
		tools: [{ type: "code_execution" }],
		generation_config: {
			thinking_level: hasVideo ? "medium" : "high",
			max_output_tokens: 16384,
		},
		store: false,
	});

	const { codeBlocks, stdoutBlocks, charts } = extractCodeExecutionArtifacts(
		quantInteraction.steps,
	);

	// Step B: External web + URL catalyst sweep in a SEPARATE interaction call (Endpoint Separation)
	const catalystUrls = (params.catalystUrls ?? []).slice(0, 3);
	const catalystTools: Array<
		{ type: "google_search" } | { type: "url_context" }
	> =
		catalystUrls.length > 0
			? [{ type: "google_search" }, { type: "url_context" }]
			: [{ type: "google_search" }];

	const catalystPrompt = [
		STATIC_MULTIMODAL_COMPLIANCE_PREFIX,
		`Summarize upcoming earnings, macro events, SEC 8-K/10-Q catalysts, and analyst consensus shifts for: ${cleanedTickers.join(", ")}.`,
		catalystUrls.length > 0
			? `Inspect these catalyst URLs: ${catalystUrls.join(", ")}.`
			: "",
	]
		.filter(Boolean)
		.join(" ");

	const catalystInteraction = await v1Client.interactions.create({
		model: "gemini-4-hydrogen",
		input: catalystPrompt,
		tools: catalystTools,
		generation_config: {
			thinking_level: "medium",
			max_output_tokens: 4096,
		},
		store: false,
	});

	const citations = extractCitationsFromSteps(catalystInteraction.steps);

	// Step C: Calibrated zero-output-token Decisions API triage
	let triage: MorningBriefTriage | null = null;
	let triageWarning: string | undefined;

	try {
		const decisionRes = await v1betaClient.decisions.create({
			model: "gemini-decision-1",
			input: [
				{
					type: "text",
					text: `Tickers: ${cleanedTickers.join(", ")}\nBrief:\n${(quantInteraction.output_text || "").slice(0, 3000)}\nCatalysts:\n${(catalystInteraction.output_text || "").slice(0, 2000)}`,
				},
			],
			questions: {
				volatility_regime: {
					type: "choice",
					instructions:
						"Classify the near-term volatility regime indicated by the data.",
					criteria: {
						low_vol: "Low volatility and calm technical regime",
						normal: "Normal range-bound market conditions",
						elevated_event_risk:
							"Elevated catalyst, earnings, or macro event risk",
						high_stress: "High volatility stress or sharp drawdown regime",
					},
				},
				material_catalyst_detected: {
					type: "noul",
					instructions:
						"Is there a material near-term earnings, regulatory, or macro catalyst noted?",
				},
				multi_document_conflict: {
					type: "noul",
					instructions:
						"Do the analyzed figures or filings show conflicting signals requiring deeper review?",
				},
				attention_urgency: {
					type: "score",
					instructions:
						"Score monitoring attention priority from 0 (routine) to 4 (immediate risk review).",
					criteria: [
						"Routine monitoring",
						"Low attention",
						"Moderate attention",
						"Elevated attention",
						"Immediate risk review",
					],
				},
			},
		});

		const answers = decisionRes.answers;
		if (answers) {
			const regime = answers.volatility_regime;
			const catalyst = answers.material_catalyst_detected;
			const conflict = answers.multi_document_conflict;
			const urgency = answers.attention_urgency;
			triage = {
				volatilityRegime:
					regime?.type === "choice" ? regime.choice : "normal",
				regimeConfidence: regime?.confidence ?? 0,
				materialCatalystDetected: {
					probability: catalyst?.type === "noul" ? catalyst.noul : 0,
					confidence: catalyst?.confidence ?? 0,
				},
				multiDocumentConflict: {
					probability: conflict?.type === "noul" ? conflict.noul : 0,
					confidence: conflict?.confidence ?? 0,
				},
				attentionUrgency: {
					score: urgency?.type === "score" ? urgency.score : 0,
					confidence: urgency?.confidence ?? 0,
				},
			};
		}
	} catch (err) {
		logger.warn("Gemini regime triage failed", { error: String(err) });
		triageWarning = "Market triage was unavailable for this brief.";
	}

	return {
		tickers: cleanedTickers,
		model,
		summary: quantInteraction.output_text || "Brief generated.",
		catalysts: catalystInteraction.output_text || "",
		citations,
		codeBlocks,
		stdoutBlocks,
		charts,
		triage,
		triageWarning,
		disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
		generatedAt: new Date().toISOString(),
	};
}

// ============================================================================
// Module 2: Multimodal Credit Evidence + Cross-Modal Vault (gemini-embedding-2)
// ============================================================================

const CREDIT_EVIDENCE_SCHEMA: Record<string, unknown> = {
	type: "object",
	properties: {
		summary: { type: "string" },
		bureauOrCollector: { type: ["string", "null"] },
		postmarkDate: { type: ["string", "null"] },
		responseDeadlineDate: { type: ["string", "null"] },
		fcraClockDaysRemaining: { type: ["number", "null"] },
		accountLast4: { type: ["string", "null"] },
		detectedAnomalies: { type: "array", items: { type: "string" } },
		statutoryAngles: { type: "array", items: { type: "string" } },
		recommendedNextStep: { type: "string" },
	},
	required: [
		"summary",
		"detectedAnomalies",
		"statutoryAngles",
		"recommendedNextStep",
	],
};

export async function indexVaultArtifact(params: {
	userId: string;
	title: string;
	modality: VaultModality;
	summary: string;
	mimeType?: string;
	base64Data?: string;
	tags?: string[];
}): Promise<VaultArtifactSummary> {
	const client = createGeminiClient();
	const parts: Array<
		| { text: string }
		| { inlineData: { data: string; mimeType: string } }
	> = [
		{
			text: `${params.title}\nModality: ${params.modality}\nTags: ${(params.tags ?? []).join(", ")}\n${params.summary}`,
		},
	];

	if (params.base64Data && params.mimeType) {
		const cleaned = assertBase64WithinLimit(
			params.base64Data,
			MAX_DOCUMENT_BYTES,
			params.title,
		);
		parts.push({
			inlineData: { data: cleaned, mimeType: params.mimeType },
		});
	}

	const embedRes = await client.models.embedContent({
		model: "gemini-embedding-2",
		contents: [{ role: "user", parts }],
	});

	const embedding =
		embedRes.embeddings?.[0]?.values ??
		(embedRes as { embedding?: { values?: number[] } }).embedding?.values ??
		[];

	if (!userVaults.has(params.userId) && userVaults.size >= MAX_VAULT_USERS) {
		const oldestKey = userVaults.keys().next().value;
		if (oldestKey) userVaults.delete(oldestKey);
	}

	const list = userVaults.get(params.userId) ?? [];
	const record: StoredVaultRecord = {
		id: `vault_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
		userId: params.userId,
		title: params.title.trim(),
		modality: params.modality,
		summary: params.summary.trim(),
		tags: (params.tags ?? []).map((t) => t.trim()).filter(Boolean),
		createdAt: new Date().toISOString(),
		embedding,
	};

	const nextList = [record, ...list].slice(0, MAX_VAULT_ITEMS_PER_USER);
	userVaults.set(params.userId, nextList);

	return {
		id: record.id,
		title: record.title,
		modality: record.modality,
		summary: record.summary,
		tags: record.tags,
		createdAt: record.createdAt,
	};
}

export async function searchVaultArtifacts(params: {
	userId: string;
	query: string;
	topK?: number;
}): Promise<VaultSearchMatch[]> {
	const records = userVaults.get(params.userId) ?? [];
	if (records.length === 0) return [];

	const client = createGeminiClient();
	const embedRes = await client.models.embedContent({
		model: "gemini-embedding-2",
		contents: params.query.trim(),
	});

	const queryVec =
		embedRes.embeddings?.[0]?.values ??
		(embedRes as { embedding?: { values?: number[] } }).embedding?.values ??
		[];

	const topK = Math.max(1, Math.min(20, params.topK ?? 5));

	return records
		.map((rec) => ({
			id: rec.id,
			title: rec.title,
			modality: rec.modality,
			summary: rec.summary,
			tags: rec.tags,
			createdAt: rec.createdAt,
			similarity: Number(
				cosineSimilarity(queryVec, rec.embedding).toFixed(4),
			),
		}))
		.sort((a, b) => b.similarity - a.similarity)
		.slice(0, topK);
}

export function listVaultArtifacts(userId: string): VaultArtifactSummary[] {
	return (userVaults.get(userId) ?? []).map((rec) => ({
		id: rec.id,
		title: rec.title,
		modality: rec.modality,
		summary: rec.summary,
		tags: rec.tags,
		createdAt: rec.createdAt,
	}));
}

export async function analyzeCreditEvidence(params: {
	userId: string;
	sourceMode: CreditEvidenceSourceMode;
	mimeType: string;
	base64Data: string;
	fileName?: string;
	userNote?: string;
	indexIntoVault?: boolean;
}): Promise<CreditEvidenceAnalysisResult> {
	const cleaned = assertBase64WithinLimit(
		params.base64Data,
		MAX_DOCUMENT_BYTES,
		params.fileName || "credit evidence",
	);

	const resolutionUsed: "low" | "high" =
		params.sourceMode === "physical_mail_photo" ? "high" : "low";

	const isPdf = params.mimeType === "application/pdf";
	const mediaBlock = isPdf
		? {
				type: "document" as const,
				data: cleaned,
				mime_type: params.mimeType,
				resolution: resolutionUsed,
			}
		: {
				type: "image" as const,
				data: cleaned,
				mime_type: params.mimeType,
				resolution: resolutionUsed,
			};

	const modeInstruction =
		params.sourceMode === "physical_mail_photo"
			? "This is a physical mail photo. Read envelope postmarks, USPS green-card dates, furnisher codes, and fine-print disclaimers to track FCRA § 611 30-to-45-day timelines."
			: "This is a multi-page credit bureau PDF. Scan tradelines for DOFD re-aging, duplicate collections, balance mismatches, and post-forbearance late markers.";

	const prompt = [
		STATIC_MULTIMODAL_COMPLIANCE_PREFIX,
		modeInstruction,
		params.fileName ? `Filename: ${params.fileName}.` : "",
		params.userNote ? `User context: ${params.userNote}.` : "",
	]
		.filter(Boolean)
		.join(" ");

	const v1Client = createGeminiClient();
	const v1betaClient = createGeminiClient("v1beta");

	const interaction = await v1Client.interactions.create({
		model: "gemini-4-hydrogen",
		input: [mediaBlock, { type: "text", text: prompt }],
		generation_config: {
			thinking_level: "medium",
			max_output_tokens: 8192,
		},
		response_format: {
			type: "text",
			mime_type: "application/json",
			schema: CREDIT_EVIDENCE_SCHEMA,
		},
		// Credit files are never kept at Google, so there is no follow-up to chain.
		store: false,
	});

	const parsed = safeParseJson<Partial<CreditEvidenceExtraction>>(
		interaction.output_text,
		{},
	);

	const extraction: CreditEvidenceExtraction = {
		summary: parsed.summary || interaction.output_text || "Credit evidence analyzed.",
		bureauOrCollector: parsed.bureauOrCollector ?? null,
		postmarkDate: parsed.postmarkDate ?? null,
		responseDeadlineDate: parsed.responseDeadlineDate ?? null,
		fcraClockDaysRemaining:
			typeof parsed.fcraClockDaysRemaining === "number"
				? parsed.fcraClockDaysRemaining
				: null,
		accountLast4: parsed.accountLast4 ?? null,
		detectedAnomalies: Array.isArray(parsed.detectedAnomalies)
			? parsed.detectedAnomalies
			: [],
		statutoryAngles: Array.isArray(parsed.statutoryAngles)
			? parsed.statutoryAngles
			: [],
		recommendedNextStep:
			parsed.recommendedNextStep ||
			"Verify dates and account numbers before preparing a draft response.",
	};

	let triage: CreditEvidenceTriage | null = null;
	let triageWarning: string | undefined;

	try {
		const decisionRes = await v1betaClient.decisions.create({
			model: "gemini-decision-1",
			input: [
				mediaBlock,
				{
					type: "text",
					text: `Summary: ${extraction.summary}. Anomalies: ${extraction.detectedAnomalies.join("; ") || "none"}.`,
				},
			],
			questions: {
				discrepancy_type: {
					type: "choice",
					instructions: "Classify the primary credit reporting or mail pattern.",
					criteria: {
						re_aging_dofd: "DOFD re-aging or altered delinquency date",
						duplicate_collection: "Duplicate collection tradeline",
						balance_mismatch: "Balance, limit, or status mismatch across bureaus",
						post_forbearance_late: "Incorrect late marker during/after forbearance",
						stall_letter: "Bureau/collector stall or generic verification letter",
						verified_accurate: "No obvious discrepancy detected",
					},
				},
				fcra_611_clock_triggered: {
					type: "noul",
					instructions:
						"Does this item reflect an active or overdue FCRA Section 611 30-to-45-day investigation window?",
				},
				mov_escalation_candidate: {
					type: "noul",
					instructions:
						"Does this evidence warrant a Round 2 Method of Verification (MOV) or CFPB follow-up draft?",
				},
				urgency: {
					type: "score",
					instructions: "Score deadline urgency from 0 (archive) to 4 (immediate).",
					criteria: [
						"Informational archive",
						"Low urgency",
						"Moderate urgency",
						"Approaching statutory deadline",
						"Immediate action window",
					],
				},
			},
		});

		const answers = decisionRes.answers;
		if (answers) {
			const dtype = answers.discrepancy_type;
			const clock = answers.fcra_611_clock_triggered;
			const mov = answers.mov_escalation_candidate;
			const urg = answers.urgency;
			triage = {
				discrepancyType:
					dtype?.type === "choice" ? dtype.choice : "verified_accurate",
				discrepancyConfidence: dtype?.confidence ?? 0,
				fcra611ClockTriggered: {
					probability: clock?.type === "noul" ? clock.noul : 0,
					confidence: clock?.confidence ?? 0,
				},
				movEscalationCandidate: {
					probability: mov?.type === "noul" ? mov.noul : 0,
					confidence: mov?.confidence ?? 0,
				},
				urgency: {
					score: urg?.type === "score" ? urg.score : 0,
					confidence: urg?.confidence ?? 0,
				},
			};
		}
	} catch (err) {
		logger.warn("Gemini credit triage failed", { error: String(err) });
		triageWarning = "Automatic categorization was unavailable for this document.";
	}

	let vaultRecordId: string | undefined;
	if (params.indexIntoVault) {
		const indexed = await indexVaultArtifact({
			userId: params.userId,
			title:
				params.fileName ||
				extraction.bureauOrCollector ||
				"Credit Evidence Artifact",
			modality: isPdf ? "document" : "image",
			summary: `${extraction.summary} Anomalies: ${extraction.detectedAnomalies.join("; ")}`,
			mimeType: params.mimeType,
			base64Data: cleaned,
			tags: [params.sourceMode, ...(triage ? [triage.discrepancyType] : [])],
		});
		vaultRecordId = indexed.id;
	}

	return {
		sourceMode: params.sourceMode,
		resolutionUsed,
		extraction,
		triage,
		triageWarning,
		vaultRecordId,
		model: "gemini-4-hydrogen",
		triageModel: triage ? "gemini-decision-1" : null,
		disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
		analyzedAt: new Date().toISOString(),
	};
}

// ============================================================================
// Module 3: AI Financial Podcast & Visual Narration (gemini-3.8-flash-tts)
// ============================================================================

const PODCAST_SCRIPT_SCHEMA: Record<string, unknown> = {
	type: "object",
	properties: {
		title: { type: "string" },
		summary: { type: "string" },
		turns: {
			type: "array",
			items: {
				type: "object",
				properties: {
					speaker: { type: "string", enum: ["Maya", "Devon"] },
					style: { type: "string" },
					text: { type: "string" },
					estimatedSeconds: { type: "number" },
				},
				required: ["speaker", "style", "text", "estimatedSeconds"],
			},
		},
	},
	required: ["title", "summary", "turns"],
};

export async function generateFinancialPodcast(params: {
	topic: string;
	financialContext?: string;
	tone?: "conversational" | "analytical" | "encouraging";
	chartImage?: {
		mimeType: "image/png" | "image/jpeg" | "image/webp";
		base64Data: string;
	};
	hostVoices?: { hostA?: string; hostB?: string };
}): Promise<FinancialPodcastResult> {
	const v1Client = createGeminiClient();
	const tone = params.tone || "conversational";
	const hostA = params.hostVoices?.hostA || "Kore";
	const hostB = params.hostVoices?.hostB || "Charon";

	const scriptInput: Array<
		| { type: "text"; text: string }
		| { type: "image"; data: string; mime_type: string }
	> = [];

	if (params.chartImage) {
		const cleanedChart = assertBase64WithinLimit(
			params.chartImage.base64Data,
			MAX_DOCUMENT_BYTES,
			"Chart image",
		);
		scriptInput.push({
			type: "image",
			data: cleanedChart,
			mime_type: params.chartImage.mimeType,
		});
	}

	const scriptPrompt = [
		STATIC_MULTIMODAL_COMPLIANCE_PREFIX,
		`Write a tight 6-to-8 turn two-host financial audio briefing script (hosts: Maya and Devon) in a ${tone} tone.`,
		`Topic: ${params.topic}.`,
		params.financialContext
			? `User financial summary context: ${params.financialContext}.`
			: "",
		params.chartImage
			? "Reference specific visible trends, lines, or inflection points from the attached chart image naturally."
			: "",
		"Keep each turn 1-3 crisp spoken sentences (no markdown bullets or asterisks inside spoken text). End with a brief educational reminder.",
	]
		.filter(Boolean)
		.join(" ");

	scriptInput.push({ type: "text", text: scriptPrompt });

	const scriptInteraction = await v1Client.interactions.create({
		model: "gemini-4-hydrogen",
		input: scriptInput,
		generation_config: {
			thinking_level: "medium",
			max_output_tokens: 4096,
		},
		response_format: {
			type: "text",
			mime_type: "application/json",
			schema: PODCAST_SCRIPT_SCHEMA,
		},
		store: false,
	});

	const fallbackScript = {
		title: params.topic,
		summary: "Two-host Fynvita audio briefing.",
		turns: [
			{
				speaker: "Maya" as const,
				style: "warm, engaging",
				text: `Welcome to your Fynvita briefing on ${params.topic}.`,
				estimatedSeconds: 5,
			},
			{
				speaker: "Devon" as const,
				style: "calm, analytical",
				text: "Let's walk through the key numbers and educational next steps.",
				estimatedSeconds: 5,
			},
		],
	};

	const parsed = safeParseJson<{
		title?: string;
		summary?: string;
		turns?: PodcastTurn[];
	}>(scriptInteraction.output_text, fallbackScript);

	const turns: PodcastTurn[] =
		Array.isArray(parsed.turns) && parsed.turns.length > 0
			? parsed.turns.map((t) => ({
					speaker: t.speaker === "Devon" ? "Devon" : "Maya",
					style: t.style || "natural",
					text: String(t.text || "").trim(),
					estimatedSeconds:
						typeof t.estimatedSeconds === "number" && t.estimatedSeconds > 0
							? t.estimatedSeconds
							: 6,
				}))
			: fallbackScript.turns;

	// Build full transcript with byte-accurate speech_metadata annotations
	let fullScript = "";
	const annotations: Array<{
		type: "speech_metadata";
		speaker: string;
		style: string;
		start_index: number;
		end_index: number;
	}> = [];

	for (const turn of turns) {
		if (!turn.text) continue;
		const line = `${turn.speaker}: ${turn.text}\n`;
		const startIndex = Buffer.byteLength(fullScript, "utf8");
		fullScript += line;
		const endIndex = Buffer.byteLength(fullScript, "utf8");
		annotations.push({
			type: "speech_metadata",
			speaker: turn.speaker,
			style: turn.style,
			start_index: startIndex,
			end_index: endIndex,
		});
	}

	const ttsInteraction = await v1Client.interactions.create({
		model: "gemini-3.8-flash-tts",
		input: [
			{
				type: "text",
				text: fullScript,
				annotations,
			},
		],
		response_modalities: ["audio"],
		generation_config: {
			speech_config: [
				{ speaker: "Maya", voice: hostA },
				{ speaker: "Devon", voice: hostB },
			],
		},
		store: false,
	});

	let audioBase64 = ttsInteraction.output_audio?.data || "";
	let audioMimeType = ttsInteraction.output_audio?.mime_type || "audio/wav";

	if (!audioBase64 && Array.isArray(ttsInteraction.steps)) {
		for (const step of ttsInteraction.steps) {
			if (step.type === "model_output" && Array.isArray(step.content)) {
				for (const item of step.content) {
					if (item.type === "audio" && item.data) {
						audioBase64 = item.data;
						audioMimeType = item.mime_type || "audio/wav";
					}
				}
			}
		}
	}

	if (!audioBase64) {
		throw new Error("Gemini TTS did not return an audio payload");
	}

	const totalDurationSeconds = turns.reduce(
		(sum, t) => sum + t.estimatedSeconds,
		0,
	);
	const title = parsed.title || params.topic;
	const summary = parsed.summary || `Audio briefing on ${params.topic}`;

	return {
		title,
		summary,
		turns,
		audioBase64,
		audioMimeType,
		totalDurationSeconds,
		bargeInContext: `Active podcast episode "${title}": ${summary}\nTranscript excerpt:\n${turns.map((t) => `${t.speaker}: ${t.text}`).join(" ").slice(0, 420)}`,
		scriptModel: "gemini-4-hydrogen",
		ttsModel: "gemini-3.8-flash-tts",
		disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
		generatedAt: new Date().toISOString(),
	};
}

// ============================================================================
// Module 4: Verified Quantitative Financial Simulator (code_execution)
// ============================================================================

export async function runVerifiedFinancialSimulation(params: {
	userId: string;
	scenarioType: QuantScenarioType;
	prompt: string;
	previousInteractionId?: string;
	attachment?: {
		mimeType: string;
		base64Data: string;
		fileName?: string;
	};
}): Promise<QuantSimulationResult> {
	const v1Client = createGeminiClient();

	const inputBlocks: Array<
		| { type: "text"; text: string }
		| { type: "document"; data: string; mime_type: string }
		| { type: "image"; data: string; mime_type: string }
	> = [{ type: "text", text: STATIC_MULTIMODAL_COMPLIANCE_PREFIX }];

	if (params.attachment) {
		const cleaned = assertBase64WithinLimit(
			params.attachment.base64Data,
			MAX_DOCUMENT_BYTES,
			params.attachment.fileName || "simulation input",
		);
		const isImage = params.attachment.mimeType.startsWith("image/");
		inputBlocks.push(
			isImage
				? {
						type: "image",
						data: cleaned,
						mime_type: params.attachment.mimeType,
					}
				: {
						type: "document",
						data: cleaned,
						mime_type: params.attachment.mimeType,
					},
		);
	}

	const scenarioHints: Record<QuantScenarioType, string> = {
		debt_payoff:
			"Compare avalanche vs snowball payoff timelines, total interest paid, and monthly schedule.",
		refinance_breakeven:
			"Compute closing-cost breakeven month, monthly payment delta, and net lifetime interest savings.",
		retirement_monte_carlo:
			"Run a 1,000-path Monte Carlo simulation reporting 10th, 50th, and 90th percentile outcomes.",
		credit_utilization:
			"Compute current vs target AZEO utilization per card and total revolving balance payoff plan.",
		custom: "Model the user's quantitative personal-finance scenario accurately.",
	};

	const simPrompt = [
		`Scenario type: ${params.scenarioType}. ${scenarioHints[params.scenarioType]}`,
		`User inputs / question: ${params.prompt}`,
		"ALWAYS write and execute Python via code_execution to compute exact numbers (never mental math).",
		"Print a clean markdown table or CSV summary to stdout and, when matplotlib is available, generate a high-DPI dark-mode PNG chart comparing the scenarios.",
		"Inspect any rendered output before summarizing.",
	].join(" ");

	inputBlocks.push({ type: "text", text: simPrompt });

	const interaction = await v1Client.interactions.create({
		model: "gemini-4-hydrogen",
		previous_interaction_id: params.previousInteractionId
			? openInteractionHandle(params.previousInteractionId, params.userId, resolveGeminiApiKey())
			: undefined,
		input: inputBlocks,
		tools: [{ type: "code_execution" }],
		generation_config: {
			thinking_level: "high",
			max_output_tokens: 16384,
		},
		// Kept at Google so a follow-up can continue it, but never with an uploaded file.
		store: !params.attachment,
	});

	const { codeBlocks, stdoutBlocks, charts } = extractCodeExecutionArtifacts(
		interaction.steps,
	);

	return {
		interactionId: params.attachment
			? null
			: sealInteractionId(interaction.id, params.userId, resolveGeminiApiKey()),
		scenarioType: params.scenarioType,
		answer: interaction.output_text || "Simulation completed.",
		codeBlocks,
		stdoutBlocks,
		charts,
		model: "gemini-4-hydrogen",
		disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
		simulatedAt: new Date().toISOString(),
	};
}

// ============================================================================
// Module 5: Financial Roadmap & Milestone Visual Studio (gemini-nano-banana-3)
// ============================================================================

export async function generateFinancialVisual(params: {
	preset: VisualStudioPreset;
	prompt: string;
	aspectRatio?: VisualAspectRatio;
	imageSize?: VisualImageSize;
	referenceImages?: Array<{
		mimeType: "image/png" | "image/jpeg" | "image/webp";
		base64Data: string;
	}>;
}): Promise<VisualStudioResult> {
	// v1beta + 300s timeout required for background="transparent", image/png, and svg_layering.
	// NEVER pass max_output_tokens to gemini-nano-banana-3.
	const v1betaClient = createGeminiClient("v1beta", 300_000);

	const aspectRatio: VisualAspectRatio =
		params.preset === "milestone_badge"
			? "1:1"
			: params.aspectRatio ||
				(params.preset === "svg_infographic" ? "16:9" : "3:4");
	const imageSize: VisualImageSize = params.imageSize || "2K";

	const inputBlocks: Array<
		| { type: "text"; text: string }
		| { type: "image"; data: string; mime_type: string }
	> = [];

	for (const ref of (params.referenceImages ?? []).slice(0, 14)) {
		const cleaned = assertBase64WithinLimit(
			ref.base64Data,
			MAX_DOCUMENT_BYTES,
			"Reference image",
		);
		inputBlocks.push({
			type: "image",
			data: cleaned,
			mime_type: ref.mimeType,
		});
	}

	const presetDirectives: Record<VisualStudioPreset, string> = {
		goal_poster:
			"Create a crisp, modern editorial personal-finance milestone poster with clean typography and legible layout.",
		svg_infographic:
			"Create a clean, well-structured layered vector financial roadmap infographic with editable labels and clear visual hierarchy.",
		milestone_badge:
			"Create a polished, high-precision circular financial achievement emblem badge with crisp edges, centered composition, and no drop shadow on a transparent background.",
	};

	inputBlocks.push({
		type: "text",
		text: `${presetDirectives[params.preset]} Subject: ${params.prompt}`,
	});

	const isSvg = params.preset === "svg_infographic";
	const isBadge = params.preset === "milestone_badge";

	const interaction = await v1betaClient.interactions.create({
		model: "gemini-nano-banana-3",
		input: inputBlocks,
		response_modalities: ["text", "image"],
		generation_config: isSvg
			? {
					image_config: { task: "svg_layering" },
					thinking_level: "medium",
				}
			: {
					thinking_level: "medium",
				},
		response_format: isSvg
			? {
					type: "image",
					aspect_ratio: aspectRatio,
					image_size: imageSize,
				}
			: {
					type: "image",
					...(isBadge ? { background: "transparent" as const } : {}),
					mime_type: "image/png",
					aspect_ratio: aspectRatio,
					image_size: imageSize,
				},
		store: false,
	});

	let imageBase64: string | null = interaction.output_image?.data ?? null;
	let imageMimeType = interaction.output_image?.mime_type || "image/png";
	let svgMarkup: string | null = null;

	for (const step of interaction.steps ?? []) {
		if (step.type !== "model_output" || !Array.isArray(step.content)) continue;
		for (const item of step.content) {
			if (item.type === "image" && item.data) {
				const mime = String(item.mime_type || "");
				if (mime.includes("svg")) {
					svgMarkup = Buffer.from(item.data, "base64").toString("utf8");
				} else {
					imageBase64 = item.data;
					imageMimeType = mime || "image/png";
				}
			}
		}
	}

	if (!imageBase64 && !svgMarkup) {
		throw new Error("Nano Banana 3 did not return an image or SVG output");
	}

	return {
		preset: params.preset,
		model: "gemini-nano-banana-3",
		imageBase64,
		imageMimeType,
		svgMarkup,
		caption: interaction.output_text || `${params.preset.replace(/_/g, " ")} generated.`,
		aspectRatio,
		imageSize,
		disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
		generatedAt: new Date().toISOString(),
	};
}

// ============================================================================
// Module 6: Batch Call & Portal Shield (gemini-3.5-transcribe + agentic video)
// ============================================================================

const CALL_EXTRACTION_SCHEMA: Record<string, unknown> = {
	type: "object",
	properties: {
		summary: { type: "string" },
		speakers: { type: "array", items: { type: "string" } },
		promisedTerms: { type: "array", items: { type: "string" } },
		referenceNumbers: { type: "array", items: { type: "string" } },
		keyDates: { type: "array", items: { type: "string" } },
		followUpActions: { type: "array", items: { type: "string" } },
	},
	required: [
		"summary",
		"speakers",
		"promisedTerms",
		"referenceNumbers",
		"keyDates",
		"followUpActions",
	],
};

export async function analyzeCallOrPortalRecording(params: {
	mediaKind: "audio" | "video";
	mimeType: string;
	base64Data: string;
	fileName?: string;
	transcriptionMode?: "smart" | "verbatim";
	counterparty?: string;
	customVocabulary?: string[];
}): Promise<CallOrPortalAnalysisResult> {
	const cleaned = assertBase64WithinLimit(
		params.base64Data,
		MAX_MEDIA_BYTES,
		params.fileName || `${params.mediaKind} recording`,
	);

	const v1Client = createGeminiClient();
	const v1betaClient = createGeminiClient("v1beta");

	let transcript = "";
	let transcriptionModel: string | null = null;
	let extraction: CallExtraction;

	if (params.mediaKind === "audio") {
		transcriptionModel = "gemini-3.5-transcribe";
		const vocab = Array.from(
			new Set([
				...DEFAULT_STATUTORY_VOCAB,
				...(params.customVocabulary ?? []).map((w) => w.trim()).filter(Boolean),
			]),
		).slice(0, 100);

		const transcribeInteraction = await v1Client.interactions.create({
			model: "gemini-3.5-transcribe",
			input: [
				{
					type: "audio",
					data: cleaned,
					mime_type: params.mimeType,
				},
			],
			generation_config: {
				transcription_config: {
					mode: params.transcriptionMode || "smart",
					diarization_mode: "speaker",
					custom_vocabulary: vocab,
				},
			},
			store: false,
		});

		transcript = transcribeInteraction.output_text || "";

		const extractPrompt = [
			STATIC_MULTIMODAL_COMPLIANCE_PREFIX,
			params.counterparty ? `Counterparty: ${params.counterparty}.` : "",
			"Extract speakers, promised settlement/payment terms, confirmation or reference numbers, key dates, and recommended follow-up checklist items from this call transcript:",
			transcript,
		]
			.filter(Boolean)
			.join("\n");

		const extractInteraction = await v1Client.interactions.create({
			model: "gemini-4-hydrogen",
			input: extractPrompt,
			generation_config: {
				thinking_level: "medium",
				max_output_tokens: 4096,
			},
			response_format: {
				type: "text",
				mime_type: "application/json",
				schema: CALL_EXTRACTION_SCHEMA,
			},
			store: false,
		});

		const parsed = safeParseJson<Partial<CallExtraction>>(
			extractInteraction.output_text,
			{},
		);
		extraction = {
			summary: parsed.summary || "Audio call analyzed.",
			speakers: Array.isArray(parsed.speakers) ? parsed.speakers : [],
			promisedTerms: Array.isArray(parsed.promisedTerms)
				? parsed.promisedTerms
				: [],
			referenceNumbers: Array.isArray(parsed.referenceNumbers)
				? parsed.referenceNumbers
				: [],
			keyDates: Array.isArray(parsed.keyDates) ? parsed.keyDates : [],
			followUpActions: Array.isArray(parsed.followUpActions)
				? parsed.followUpActions
				: [],
		};
	} else {
		// Screen-recorded lender/debt portal walkthrough video using agentic video processing
		const videoPrompt = [
			STATIC_MULTIMODAL_COMPLIANCE_PREFIX,
			params.counterparty ? `Portal / Counterparty: ${params.counterparty}.` : "",
			"Inspect this screen-recorded financial or debt-portal walkthrough visually and audibly.",
			"Identify hidden fee disclosures, APR changes, recurring autopay terms, cancellation friction, key dates, and verification steps.",
		]
			.filter(Boolean)
			.join(" ");

		const videoInteraction = await v1Client.interactions.create({
			model: "gemini-4-hydrogen",
			input: [
				{
					type: "video",
					data: cleaned,
					mime_type: params.mimeType,
					processing: "agentic",
				},
				{ type: "text", text: videoPrompt },
			],
			generation_config: {
				thinking_level: "medium",
				max_output_tokens: 8192,
			},
			response_format: {
				type: "text",
				mime_type: "application/json",
				schema: CALL_EXTRACTION_SCHEMA,
			},
			store: false,
		});

		const parsed = safeParseJson<Partial<CallExtraction>>(
			videoInteraction.output_text,
			{},
		);
		transcript = parsed.summary || videoInteraction.output_text || "";
		extraction = {
			summary: parsed.summary || "Portal recording analyzed.",
			speakers: Array.isArray(parsed.speakers) ? parsed.speakers : [],
			promisedTerms: Array.isArray(parsed.promisedTerms)
				? parsed.promisedTerms
				: [],
			referenceNumbers: Array.isArray(parsed.referenceNumbers)
				? parsed.referenceNumbers
				: [],
			keyDates: Array.isArray(parsed.keyDates) ? parsed.keyDates : [],
			followUpActions: Array.isArray(parsed.followUpActions)
				? parsed.followUpActions
				: [],
		};
	}

	let triage: CallShieldTriage | null = null;
	let triageWarning: string | undefined;

	try {
		const decisionRes = await v1betaClient.decisions.create({
			model: "gemini-decision-1",
			input: [
				{
					type: "text",
					text: `Transcript/Summary:\n${(transcript || extraction.summary).slice(0, 4000)}\nPromised terms: ${extraction.promisedTerms.join("; ")}`,
				},
			],
			questions: {
				call_category: {
					type: "choice",
					instructions: "Classify the call or portal recording.",
					criteria: {
						debt_collector: "Third-party debt collector communication",
						credit_bureau: "Credit bureau representative or dispute portal",
						mortgage_or_auto_lender: "Mortgage, student, or auto loan servicer",
						credit_card_issuer: "Credit card billing or retention call",
						portal_walkthrough: "Financial portal or fee disclosure walkthrough",
						personal_voice_memo: "User personal financial voice note",
					},
				},
				possible_fdcpa_signal: {
					type: "noul",
					instructions:
						"Are there indicators worth documenting for FDCPA review (e.g., undisclosed collector identity, threats, disputed debt pressure)?",
				},
				possible_fcra_dispute_signal: {
					type: "noul",
					instructions:
						"Does the interaction reveal inaccurate credit reporting or an unfulfilled dispute promise?",
				},
				hidden_fee_or_misrepresentation: {
					type: "noul",
					instructions:
						"Are unexpected fees, hidden APR terms, or misleading statements visible or stated?",
				},
				urgency: {
					type: "score",
					instructions: "Score follow-up urgency from 0 (archive) to 4 (immediate).",
					criteria: [
						"Archive only",
						"Low follow-up priority",
						"Moderate follow-up priority",
						"High priority before next due date",
						"Immediate documentation recommended",
					],
				},
			},
		});

		const answers = decisionRes.answers;
		if (answers) {
			const cat = answers.call_category;
			const fdcpa = answers.possible_fdcpa_signal;
			const fcra = answers.possible_fcra_dispute_signal;
			const fee = answers.hidden_fee_or_misrepresentation;
			const urg = answers.urgency;
			triage = {
				callCategory:
					cat?.type === "choice" ? cat.choice : "personal_voice_memo",
				categoryConfidence: cat?.confidence ?? 0,
				possibleFdcpaSignal: {
					probability: fdcpa?.type === "noul" ? fdcpa.noul : 0,
					confidence: fdcpa?.confidence ?? 0,
				},
				possibleFcraDisputeSignal: {
					probability: fcra?.type === "noul" ? fcra.noul : 0,
					confidence: fcra?.confidence ?? 0,
				},
				hiddenFeeOrMisrepresentation: {
					probability: fee?.type === "noul" ? fee.noul : 0,
					confidence: fee?.confidence ?? 0,
				},
				urgency: {
					score: urg?.type === "score" ? urg.score : 0,
					confidence: urg?.confidence ?? 0,
				},
			};
		}
	} catch (err) {
		logger.warn("Gemini compliance triage failed", { error: String(err) });
		triageWarning = "Automatic call checks were unavailable for this recording.";
	}

	return {
		mediaKind: params.mediaKind,
		transcript,
		extraction,
		triage,
		triageWarning,
		transcriptionModel,
		analysisModel: "gemini-4-hydrogen",
		triageModel: triage ? "gemini-decision-1" : null,
		disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
		analyzedAt: new Date().toISOString(),
	};
}
