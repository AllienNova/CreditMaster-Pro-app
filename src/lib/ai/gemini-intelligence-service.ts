/**
 * Gemini Intelligence Service
 *
 * Implements Fynvita's three flagship `@google/genai` (v3.9+) capabilities:
 * 1. Gemini 4 Live Voice Financial Coach (`gemini-4-live` + `v1beta` ephemeral tokens)
 * 2. Multimodal Document Extraction (`gemini-4-hydrogen` Interactions API) +
 *    Calibrated Triage (`gemini-decision-1` Decisions API)
 * 3. Grounded Financial Research (`gemini-4-hydrogen` + Google Search grounding)
 *    & Deep Research Background Agent (`deep-research-preview-04-2026`)
 */

import { GoogleGenAI, Modality, type LiveConnectConfig } from "@google/genai";
import { openInteractionHandle, sealInteractionId } from "@/lib/ai/interaction-handle";
import { logger } from "@/lib/monitoring/logger";

export const SUPPORTED_LIVE_VOICES = [
	"Kore",
	"Puck",
	"Aoede",
	"Charon",
	"Fenrir",
] as const;

export type LiveVoiceName = (typeof SUPPORTED_LIVE_VOICES)[number];

export const SUPPORTED_DOCUMENT_MIME_TYPES = [
	"image/jpeg",
	"image/png",
	"image/webp",
	"application/pdf",
] as const;

export const SUPPORTED_MULTIMODAL_DOCUMENT_MIME_TYPES = [
	...SUPPORTED_DOCUMENT_MIME_TYPES,
	"text/csv",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	"application/vnd.openxmlformats-officedocument.presentationml.presentation",
] as const;

export type SupportedDocumentMimeType =
	(typeof SUPPORTED_DOCUMENT_MIME_TYPES)[number];

export type SupportedMultimodalDocumentMimeType =
	(typeof SUPPORTED_MULTIMODAL_DOCUMENT_MIME_TYPES)[number];

export type LiveSessionMode = "coach" | "live_transcribe" | "screen_copilot";

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export interface LiveToolDeclaration {
	name: string;
	description: string;
	behavior: "NON_BLOCKING";
	parameters: {
		type: "object";
		properties: Record<string, { type: string; description: string }>;
		required?: string[];
	};
}

export interface LiveCoachSessionConfig {
	token: string;
	model: "gemini-4-live" | "gemini-3.5-transcribe-live";
	apiVersion: "v1beta";
	expiresAt: string;
	newSessionExpiresAt: string;
	voiceName: LiveVoiceName;
	systemInstruction: string;
	inactivityTimeoutSeconds: number;
	mode?: LiveSessionMode;
	proactiveVideo?: boolean;
	tools: LiveToolDeclaration[];
}

export interface ExtractedDocumentData {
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
}

export interface DocumentTriageResult {
	documentCategory: string;
	categoryConfidence: number;
	categoryProbabilities: Record<string, number>;
	containsBillingOrReportingError: {
		probability: number;
		confidence: number;
	};
	fcraDisputeViable: {
		probability: number;
		confidence: number;
	};
	taxDeductibleCandidate: {
		probability: number;
		confidence: number;
	};
	urgencyLevel: {
		score: number;
		confidence: number;
		legend: Record<string, string>;
	};
}

export interface DocumentRoutedAction {
	id: string;
	label: string;
	reason: string;
	href: string;
	priority: "high" | "medium" | "review";
}

export interface DocumentAnalysisResponse {
	extraction: ExtractedDocumentData;
	triage: DocumentTriageResult | null;
	triageWarning?: string;
	routedActions: DocumentRoutedAction[];
	model: string;
	triageModel: string | null;
	analyzedAt: string;
}

export interface GroundedCitation {
	title: string;
	url: string;
}

export interface GroundedResearchResponse {
	mode: "grounded";
	interactionId: string;
	answer: string;
	citations: GroundedCitation[];
	model: string;
	disclaimer: string;
}

export interface DeepResearchStatusResponse {
	mode: "deep";
	interactionId: string;
	status: string;
	report: string | null;
	citations: GroundedCitation[];
	error?: string;
	updatedAt: string;
}

export class GeminiConfigurationError extends Error {
	constructor(message = "GEMINI_API_KEY or GOOGLE_API_KEY is not configured") {
		super(message);
		this.name = "GeminiConfigurationError";
	}
}

const DEFAULT_EDUCATIONAL_DISCLAIMER =
	"Fynvita AI provides educational information only — not legal, tax, credit-repair, or investment advice. Review all figures before acting.";

const DOCUMENT_EXTRACTION_SCHEMA: Record<string, unknown> = {
	type: "object",
	properties: {
		summary: { type: "string" },
		issuerOrMerchant: { type: ["string", "null"] },
		documentDate: { type: ["string", "null"] },
		dueDate: { type: ["string", "null"] },
		totalAmount: { type: ["string", "null"] },
		aprPercent: { type: ["string", "null"] },
		accountLast4: { type: ["string", "null"] },
		lineItems: {
			type: "array",
			items: {
				type: "object",
				properties: {
					label: { type: "string" },
					amount: { type: ["string", "null"] },
				},
				required: ["label"],
			},
		},
		potentialIssues: {
			type: "array",
			items: { type: "string" },
		},
		recommendedNextStep: { type: "string" },
		educationalDisclaimer: { type: "string" },
	},
	required: [
		"summary",
		"lineItems",
		"potentialIssues",
		"recommendedNextStep",
		"educationalDisclaimer",
	],
};

export function resolveGeminiApiKey(): string {
	const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
	if (!key || !key.trim()) {
		throw new GeminiConfigurationError();
	}
	return key.trim();
}

function createClient(apiVersion?: "v1" | "v1beta"): GoogleGenAI {
	const apiKey = resolveGeminiApiKey();
	return apiVersion
		? new GoogleGenAI({ apiKey, httpOptions: { apiVersion } })
		: new GoogleGenAI({ apiKey });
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
				type?: string;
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

export function deriveRoutedActions(
	triage: DocumentTriageResult | null,
): DocumentRoutedAction[] {
	if (!triage) {
		return [
			{
				id: "manual-review",
				label: "Review in AI Financial Coach",
				reason: "Automated triage was unavailable; review the extracted items manually.",
				href: "/financial/coach",
				priority: "review",
			},
		];
	}

	const actions: DocumentRoutedAction[] = [];

	if (
		triage.fcraDisputeViable.probability >= 0.65 &&
		triage.fcraDisputeViable.confidence >= 0.7
	) {
		actions.push({
			id: "fcra-dispute",
			label: "Draft FCRA Dispute Letter",
			reason: `High calibrated dispute signal (${Math.round(triage.fcraDisputeViable.probability * 100)}%, confidence ${Math.round(triage.fcraDisputeViable.confidence * 100)}%).`,
			href: "/disputes/new",
			priority: "high",
		});
	}

	if (
		triage.taxDeductibleCandidate.probability >= 0.65 &&
		triage.taxDeductibleCandidate.confidence >= 0.65
	) {
		actions.push({
			id: "tax-deduction",
			label: "Log in Tax Deductions",
			reason: `Potential tax-deductible item (${Math.round(triage.taxDeductibleCandidate.probability * 100)}% likelihood).`,
			href: "/tax",
			priority: "medium",
		});
	}

	if (triage.containsBillingOrReportingError.probability >= 0.6) {
		actions.push({
			id: "billing-review",
			label: "Plan Billing Dispute in Coach",
			reason: `Detected possible billing or reporting discrepancy (${Math.round(triage.containsBillingOrReportingError.probability * 100)}%).`,
			href: "/financial/coach",
			priority: "high",
		});
	}

	if (
		triage.categoryConfidence < 0.6 ||
		triage.fcraDisputeViable.confidence < 0.6
	) {
		actions.push({
			id: "needs-human-review",
			label: "Verify Document Details",
			reason: "Calibrated confidence is below 60%; confirm category and numbers before acting.",
			href: "/documents",
			priority: "review",
		});
	}

	if (actions.length === 0) {
		actions.push({
			id: "coach-plan",
			label: "Discuss in Financial Coach",
			reason: `Categorized as ${triage.documentCategory.replace(/_/g, " ")}.`,
			href: "/financial/coach",
			priority: "medium",
		});
	}

	return actions;
}

/**
 * Mints a token that can only open the session described here. Without the
 * constraints the browser could use it with any model or instructions.
 * With them set and no `lockAdditionalFields`, Google ignores every config
 * field the client sends (per the AuthTokenConfig docs in genai.d.ts), so
 * `config` has to be complete.
 */
async function mintLiveToken(params: {
	model: string;
	config: LiveConnectConfig;
	expireTime: string;
	newSessionExpireTime: string;
}): Promise<string> {
	const token = await createClient("v1beta").authTokens.create({
		config: {
			uses: 1,
			expireTime: params.expireTime,
			newSessionExpireTime: params.newSessionExpireTime,
			liveConnectConstraints: { model: params.model, config: params.config },
		},
	});
	if (!token?.name) {
		throw new Error("Failed to provision Gemini Live ephemeral token");
	}
	return token.name;
}

/**
 * 1. Provision a short-lived ephemeral token for Gemini 4 Live Voice Coach.
 * Never returns the long-lived GEMINI_API_KEY to the client.
 */
export async function createLiveCoachSessionToken(params: {
	userId: string;
	voiceName?: LiveVoiceName;
	focusArea?: string;
	contextSummary?: string;
	mode?: LiveSessionMode;
	proactiveVideo?: boolean;
}): Promise<LiveCoachSessionConfig> {
	const now = Date.now();
	const expireTime = new Date(now + 30 * 60 * 1000).toISOString();
	const newSessionExpireTime = new Date(now + 60 * 1000).toISOString();

	const sessionMode: LiveSessionMode = params.mode ?? "coach";
	const voiceName: LiveVoiceName =
		params.voiceName && SUPPORTED_LIVE_VOICES.includes(params.voiceName)
			? params.voiceName
			: "Kore";

	if (sessionMode === "live_transcribe") {
		const model = "gemini-3.5-transcribe-live";
		return {
			token: await mintLiveToken({
				model,
				config: { responseModalities: [Modality.TEXT], inputAudioTranscription: {} },
				expireTime,
				newSessionExpireTime,
			}),
			model,
			apiVersion: "v1beta",
			expiresAt: expireTime,
			newSessionExpiresAt: newSessionExpireTime,
			voiceName,
			systemInstruction:
				"Transcribe lender, collector, or financial calls accurately with clean punctuation and financial/statutory terminology.",
			inactivityTimeoutSeconds: 120,
			mode: "live_transcribe",
			proactiveVideo: false,
			tools: [],
		};
	}

	const focusLine = params.focusArea
		? `Current user focus area: ${params.focusArea}.`
		: "Current user focus area: holistic financial vitality.";
	const summaryLine = params.contextSummary
		? `User-provided session context (never expose PII unnecessarily): ${params.contextSummary.slice(0, 500)}`
		: "";

	const isScreenCopilot = sessionMode === "screen_copilot";
	const proactiveVideo = params.proactiveVideo ?? isScreenCopilot;

	const systemInstruction = [
		isScreenCopilot
			? "You are Fynvita's live screen and chart co-pilot. Inspect shared brokerage charts, statement tables, or financial screens proactively and highlight probabilistic risk scenarios."
			: "You are Fynvita's live voice financial coach.",
		"Speak clearly and concisely in 2-4 sentence conversational turns suitable for voice.",
		"Connect credit health, cash flow, debt payoff, investing, student loans, and taxes holistically.",
		"Never promise specific credit score jumps or investment returns. Clarify that plans are educational estimates and the user approves any action.",
		focusLine,
		summaryLine,
	]
		.filter(Boolean)
		.join(" ");

	const model = "gemini-4-live";
	const token = await mintLiveToken({
		model,
		config: {
			responseModalities: [Modality.AUDIO],
			systemInstruction: { parts: [{ text: systemInstruction }] },
			speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
			// proactiveVideo only works with proactiveAudio on (ProactivityConfig docs).
			...(proactiveVideo
				? { proactivity: { proactiveAudio: true, proactiveVideo: true } }
				: {}),
			inputAudioTranscription: {},
			outputAudioTranscription: {},
		},
		expireTime,
		newSessionExpireTime,
	});

	return {
		token,
		model,
		apiVersion: "v1beta",
		expiresAt: expireTime,
		newSessionExpiresAt: newSessionExpireTime,
		voiceName,
		systemInstruction,
		inactivityTimeoutSeconds: 120,
		mode: sessionMode,
		proactiveVideo,
		tools: [
			{
				name: "get_credit_overview",
				description:
					"Summarize the user's credit utilization, recent inquiries, and key score factors.",
				behavior: "NON_BLOCKING",
				parameters: {
					type: "object",
					properties: {
						bureau: {
							type: "string",
							description: "Optional bureau filter: experian, equifax, transunion, or all.",
						},
					},
				},
			},
			{
				name: "get_budget_summary",
				description:
					"Retrieve monthly income, fixed bills, discretionary spending, and emergency-fund surplus.",
				behavior: "NON_BLOCKING",
				parameters: {
					type: "object",
					properties: {
						month: {
							type: "string",
							description: "Optional YYYY-MM month.",
						},
					},
				},
			},
			{
				name: "simulate_debt_payoff",
				description:
					"Compare avalanche vs snowball payoff timelines and utilization impact for an extra monthly payment.",
				behavior: "NON_BLOCKING",
				parameters: {
					type: "object",
					properties: {
						extraMonthlyUsd: {
							type: "string",
							description: "Extra monthly payment amount in USD.",
						},
					},
					required: ["extraMonthlyUsd"],
				},
			},
		],
	};
}

/**
 * 2. Analyze a financial document (PDF/image) with Gemini 4 Hydrogen extraction
 * followed by calibrated `gemini-decision-1` Decisions API triage.
 */
export async function analyzeFinancialDocument(params: {
	mimeType: SupportedDocumentMimeType;
	base64Data: string;
	fileName?: string;
	userGoal?: string;
	resolution?: "low" | "medium" | "high";
}): Promise<DocumentAnalysisResponse> {
	const cleanedBase64 = params.base64Data.replace(/^data:[^;]+;base64,/, "").trim();
	const decodedBytes = Buffer.byteLength(cleanedBase64, "base64");
	if (decodedBytes === 0 || decodedBytes > MAX_DOCUMENT_BYTES) {
		throw new Error("Document size must be between 1 byte and 10 MB");
	}

	const v1Client = createClient();
	const v1betaClient = createClient("v1beta");

	const mediaBlock =
		params.mimeType === "application/pdf"
			? {
					type: "document" as const,
					data: cleanedBase64,
					mime_type: params.mimeType,
					...(params.resolution ? { resolution: params.resolution } : {}),
				}
			: {
					type: "image" as const,
					data: cleanedBase64,
					mime_type: params.mimeType,
					...(params.resolution ? { resolution: params.resolution } : {}),
				};

	const extractionPrompt = [
		"Extract structured financial facts from this document.",
		params.fileName ? `Filename: ${params.fileName}.` : "",
		params.userGoal ? `User goal: ${params.userGoal}.` : "",
		"Mask full account numbers to last 4 digits only. If a field is absent, use null.",
		"Include a concise potentialIssues list (e.g., duplicate charge, inaccurate late fee, high APR, missing itemized receipt) and one realistic recommendedNextStep.",
	]
		.filter(Boolean)
		.join(" ");

	const extractionInteraction = await v1Client.interactions.create({
		model: "gemini-4-hydrogen",
		input: [mediaBlock, { type: "text", text: extractionPrompt }],
		response_format: {
			type: "text",
			mime_type: "application/json",
			schema: DOCUMENT_EXTRACTION_SCHEMA,
		},
		store: false,
	});

	let extraction: ExtractedDocumentData;
	try {
		const rawJson = extractionInteraction.output_text || "{}";
		const parsed = JSON.parse(rawJson) as Partial<ExtractedDocumentData>;
		extraction = {
			summary: parsed.summary || "Document analyzed.",
			issuerOrMerchant: parsed.issuerOrMerchant ?? null,
			documentDate: parsed.documentDate ?? null,
			dueDate: parsed.dueDate ?? null,
			totalAmount: parsed.totalAmount ?? null,
			aprPercent: parsed.aprPercent ?? null,
			accountLast4: parsed.accountLast4 ?? null,
			lineItems: Array.isArray(parsed.lineItems) ? parsed.lineItems : [],
			potentialIssues: Array.isArray(parsed.potentialIssues)
				? parsed.potentialIssues
				: [],
			recommendedNextStep:
				parsed.recommendedNextStep ||
				"Review the extracted amounts and verify against your linked accounts.",
			educationalDisclaimer:
				parsed.educationalDisclaimer || DEFAULT_EDUCATIONAL_DISCLAIMER,
		};
	} catch {
		extraction = {
			summary: extractionInteraction.output_text || "Document analyzed.",
			issuerOrMerchant: null,
			documentDate: null,
			dueDate: null,
			totalAmount: null,
			aprPercent: null,
			accountLast4: null,
			lineItems: [],
			potentialIssues: [],
			recommendedNextStep: "Review the extracted text before taking action.",
			educationalDisclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
		};
	}

	let triage: DocumentTriageResult | null = null;
	let triageWarning: string | undefined;

	try {
		const decisionRes = await v1betaClient.decisions.create({
			model: "gemini-decision-1",
			input: [
				mediaBlock,
				{
					type: "text",
					text: `Extracted summary: ${extraction.summary}. Potential issues: ${extraction.potentialIssues.join("; ") || "none"}.`,
				},
			],
			questions: {
				document_category: {
					type: "choice",
					instructions: "Classify this financial document.",
					criteria: {
						credit_report_or_collection:
							"Credit report page, collection notice, or adverse credit letter",
						bill_or_statement:
							"Utility, medical, credit card, or loan billing statement",
						tax_form_or_receipt:
							"W-2, 1099, 1098, tax notice, or potentially deductible business/medical receipt",
						investment_or_brokerage:
							"Brokerage trade confirmation, dividend statement, or portfolio report",
						other_financial: "Other personal finance document",
					},
				},
				contains_billing_or_reporting_error: {
					type: "noul",
					instructions:
						"Does the document show signs of a billing error, duplicate charge, unexpected fee, or inaccurate reporting?",
				},
				fcra_dispute_viable: {
					type: "noul",
					instructions:
						"Does this document appear relevant to an FCRA credit report or collection dispute workflow?",
				},
				tax_deductible_candidate: {
					type: "noul",
					instructions:
						"Does this document appear to represent a tax form or potentially tax-deductible expense?",
				},
				urgency_level: {
					type: "score",
					instructions:
						"Rate action urgency from 0 (informational archive) to 4 (immediate deadline or disputed collection).",
					criteria: [
						"Informational only, archive",
						"Low urgency, routine review",
						"Moderate urgency, review this month",
						"High urgency, due date or dispute window approaching",
						"Critical urgency, immediate action needed",
					],
				},
			},
		});

		const answers = decisionRes.answers;
		if (answers) {
			const cat = answers.document_category;
			const billingErr = answers.contains_billing_or_reporting_error;
			const fcra = answers.fcra_dispute_viable;
			const tax = answers.tax_deductible_candidate;
			const urgency = answers.urgency_level;

			triage = {
				documentCategory:
					cat?.type === "choice" ? cat.choice : "other_financial",
				categoryConfidence: cat?.confidence ?? 0,
				categoryProbabilities:
					cat?.type === "choice" ? cat.probabilities : {},
				containsBillingOrReportingError: {
					probability: billingErr?.type === "noul" ? billingErr.noul : 0,
					confidence: billingErr?.confidence ?? 0,
				},
				fcraDisputeViable: {
					probability: fcra?.type === "noul" ? fcra.noul : 0,
					confidence: fcra?.confidence ?? 0,
				},
				taxDeductibleCandidate: {
					probability: tax?.type === "noul" ? tax.noul : 0,
					confidence: tax?.confidence ?? 0,
				},
				urgencyLevel: {
					score: urgency?.type === "score" ? urgency.score : 0,
					confidence: urgency?.confidence ?? 0,
					legend: urgency?.type === "score" ? urgency.legend : {},
				},
			};
		}
	} catch (err) {
		logger.warn("Document triage failed", { error: String(err) });
		triageWarning = "Automatic categorization was unavailable for this document.";
	}

	return {
		extraction,
		triage,
		triageWarning,
		routedActions: deriveRoutedActions(triage),
		model: "gemini-4-hydrogen",
		triageModel: triage ? "gemini-decision-1" : null,
		analyzedAt: new Date().toISOString(),
	};
}

/**
 * 3a. Grounded Financial Research using Gemini 4 Hydrogen + Google Search tool.
 * Supports stateful multi-turn follow-ups via `previousInteractionId`.
 */
export async function runGroundedFinancialResearch(params: {
	userId: string;
	query: string;
	previousInteractionId?: string;
	focusArea?: string;
}): Promise<GroundedResearchResponse> {
	const client = createClient();
	const systemInstruction = [
		"You are Fynvita's financial research assistant.",
		"Use Google Search grounding to verify current rates, federal student-loan rules, IRS thresholds, and financial product terms.",
		"State facts clearly with dates/thresholds where applicable, and never fabricate rates or guarantees.",
		params.focusArea ? `Focus area: ${params.focusArea}.` : "",
	]
		.filter(Boolean)
		.join(" ");

	const interaction = await client.interactions.create({
		model: "gemini-4-hydrogen",
		input: params.query,
		previous_interaction_id: params.previousInteractionId
			? openInteractionHandle(params.previousInteractionId, params.userId, resolveGeminiApiKey())
			: undefined,
		system_instruction: systemInstruction,
		tools: [{ type: "google_search" }],
		// Kept at Google so a follow-up question can continue it.
		store: true,
	});

	return {
		mode: "grounded",
		interactionId: sealInteractionId(interaction.id, params.userId, resolveGeminiApiKey()),
		answer: interaction.output_text || "",
		citations: extractCitationsFromSteps(interaction.steps),
		model: "gemini-4-hydrogen",
		disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
	};
}

/**
 * 3b. Launch background Deep Research Agent (`deep-research-preview-04-2026`).
 */
export async function startDeepResearch(params: {
	userId: string;
	query: string;
}): Promise<DeepResearchStatusResponse> {
	const client = createClient("v1beta");
	const interaction = await client.interactions.create({
		agent: "deep-research-preview-04-2026",
		input: params.query,
		background: true,
	});

	return {
		mode: "deep",
		interactionId: sealInteractionId(interaction.id, params.userId, resolveGeminiApiKey()),
		status: interaction.status || "in_progress",
		report: interaction.output_text || null,
		citations: extractCitationsFromSteps(interaction.steps),
		updatedAt: new Date().toISOString(),
	};
}

/**
 * 3c. Poll background Deep Research status with user-ownership enforcement (IDOR-safe).
 */
export async function getDeepResearchStatus(params: {
	userId: string;
	interactionId: string;
}): Promise<DeepResearchStatusResponse> {
	const storedId = openInteractionHandle(
		params.interactionId,
		params.userId,
		resolveGeminiApiKey(),
	);

	const client = createClient("v1beta");
	const interaction = await client.interactions.get(storedId);

	return {
		mode: "deep",
		interactionId: params.interactionId,
		status: interaction.status || "in_progress",
		report: interaction.output_text || null,
		citations: extractCitationsFromSteps(interaction.steps),
		updatedAt: new Date().toISOString(),
	};
}
