import {
	analyzeFinancialDocument,
	createLiveCoachSessionToken,
	deriveRoutedActions,
	GeminiConfigurationError,
	getDeepResearchStatus,
	runGroundedFinancialResearch,
	startDeepResearch,
} from "../gemini-intelligence-service";
import { InteractionOwnershipError, sealInteractionId } from "../interaction-handle";

const mockAuthTokensCreate = jest.fn();
const mockInteractionsCreate = jest.fn();
const mockInteractionsGet = jest.fn();
const mockDecisionsCreate = jest.fn();

jest.mock("@google/genai", () => ({
	Modality: { AUDIO: "AUDIO", TEXT: "TEXT" },
	GoogleGenAI: function MockGoogleGenAI() {
		return {
			authTokens: {
				create: (...args: unknown[]) => mockAuthTokensCreate(...args),
			},
			interactions: {
				create: (...args: unknown[]) => mockInteractionsCreate(...args),
				get: (...args: unknown[]) => mockInteractionsGet(...args),
			},
			decisions: {
				create: (...args: unknown[]) => mockDecisionsCreate(...args),
			},
		};
	},
}));

describe("gemini-intelligence-service", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = { ...originalEnv, GEMINI_API_KEY: "test-gemini-key" };
		mockAuthTokensCreate.mockReset();
		mockInteractionsCreate.mockReset();
		mockInteractionsGet.mockReset();
		mockDecisionsCreate.mockReset();
	});

	afterAll(() => {
		process.env = originalEnv;
	});

	it("throws GeminiConfigurationError when no Gemini/Google key is set", async () => {
		delete process.env.GEMINI_API_KEY;
		delete process.env.GOOGLE_API_KEY;
		await expect(
			createLiveCoachSessionToken({ userId: "user-1" }),
		).rejects.toBeInstanceOf(GeminiConfigurationError);
	});

	it("creates an ephemeral Live API coach token with NON_BLOCKING tools", async () => {
		mockAuthTokensCreate.mockResolvedValue({ name: "authTokens/ephemeral-123" });

		const session = await createLiveCoachSessionToken({
			userId: "user-1",
			voiceName: "Aoede",
			focusArea: "credit utilization",
		});

		expect(session.token).toBe("authTokens/ephemeral-123");
		expect(session.model).toBe("gemini-4-live");
		const { config } = mockAuthTokensCreate.mock.calls[0][0];
		expect(config.uses).toBe(1);
		expect(config).not.toHaveProperty("lockAdditionalFields");
		expect(config.liveConnectConstraints).toEqual({
			model: "gemini-4-live",
			config: {
				responseModalities: ["AUDIO"],
				systemInstruction: { parts: [{ text: session.systemInstruction }] },
				speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } } },
				inputAudioTranscription: {},
				outputAudioTranscription: {},
			},
		});
		expect(session.apiVersion).toBe("v1beta");
		expect(session.voiceName).toBe("Aoede");
		expect(session.inactivityTimeoutSeconds).toBe(120);
		expect(session.tools.every((t) => t.behavior === "NON_BLOCKING")).toBe(
			true,
		);
		expect(mockAuthTokensCreate).toHaveBeenCalledWith(
			expect.objectContaining({
				config: expect.objectContaining({ uses: 1 }),
			}),
		);
	});

	it("analyzes a financial PDF with gemini-4-hydrogen and triages with gemini-decision-1", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "doc-1",
			output_text: JSON.stringify({
				summary: "Medical collection notice for $420 with duplicate charge.",
				issuerOrMerchant: "Apex Collections",
				documentDate: "2026-11-10",
				dueDate: "2026-12-20",
				totalAmount: "$420.00",
				aprPercent: null,
				accountLast4: "4417",
				lineItems: [{ label: "Lab duplicate", amount: "$420.00" }],
				potentialIssues: ["Duplicate billing code"],
				recommendedNextStep: "Request itemized validation.",
				educationalDisclaimer: "Educational only.",
			}),
		});
		mockDecisionsCreate.mockResolvedValue({
			answers: {
				document_category: {
					type: "choice",
					choice: "credit_report_or_collection",
					confidence: 0.91,
					probabilities: { credit_report_or_collection: 0.91 },
				},
				contains_billing_or_reporting_error: {
					type: "noul",
					noul: 0.84,
					confidence: 0.84,
				},
				fcra_dispute_viable: {
					type: "noul",
					noul: 0.88,
					confidence: 0.88,
				},
				tax_deductible_candidate: {
					type: "noul",
					noul: 0.12,
					confidence: 0.88,
				},
				urgency_level: {
					type: "score",
					score: 3,
					confidence: 0.82,
					legend: { "3": "High urgency" },
				},
			},
		});

		const result = await analyzeFinancialDocument({
			mimeType: "application/pdf",
			base64Data: Buffer.from("%PDF-1.4 sample").toString("base64"),
			fileName: "notice.pdf",
		});

		expect(result.extraction.issuerOrMerchant).toBe("Apex Collections");
		expect(result.triage?.documentCategory).toBe("credit_report_or_collection");
		expect(result.triage?.fcraDisputeViable.probability).toBe(0.88);
		expect(result.routedActions.map((a) => a.id)).toEqual(
			expect.arrayContaining(["fcra-dispute", "billing-review"]),
		);
	});

	it("gracefully falls back when Decisions API fails", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "doc-2",
			output_text: JSON.stringify({
				summary: "Utility bill",
				lineItems: [],
				potentialIssues: [],
				recommendedNextStep: "Pay on time.",
				educationalDisclaimer: "Educational only.",
			}),
		});
		mockDecisionsCreate.mockRejectedValue(new Error("v1beta restricted"));

		const result = await analyzeFinancialDocument({
			mimeType: "image/png",
			base64Data: Buffer.from("png-bytes").toString("base64"),
		});

		expect(result.extraction.summary).toBe("Utility bill");
		expect(result.triage).toBeNull();
		expect(result.triageWarning).toBe(
			"Automatic categorization was unavailable for this document.",
		);
		expect(result.routedActions[0].id).toBe("manual-review");
	});

	it("runs Google Search grounded research and extracts deduplicated citations", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "res-1",
			output_text: "Current HYSA rates range around 4.0% APY.",
			steps: [
				{
					type: "model_output",
					content: [
						{
							type: "text",
							text: "Current HYSA rates...",
							annotations: [
								{
									type: "url_citation",
									title: "FDIC Weekly Rates",
									url: "https://www.fdic.gov/rates",
								},
								{
									type: "url_citation",
									title: "FDIC Weekly Rates",
									url: "https://www.fdic.gov/rates",
								},
							],
						},
					],
				},
			],
		});

		const res = await runGroundedFinancialResearch({
			userId: "user-1",
			query: "What are average HYSA rates?",
			previousInteractionId: sealInteractionId("res-0", "user-1", "test-gemini-key"),
		});

		expect(res.interactionId).toBe(sealInteractionId("res-1", "user-1", "test-gemini-key"));
		expect(res.citations).toEqual([
			{ title: "FDIC Weekly Rates", url: "https://www.fdic.gov/rates" },
		]);
		expect(mockInteractionsCreate).toHaveBeenCalledWith(
			expect.objectContaining({
				model: "gemini-4-hydrogen",
				tools: [{ type: "google_search" }],
				store: true,
				previous_interaction_id: "res-0",
			}),
		);
	});

	it("enforces per-user ownership on deep research polling (IDOR protection)", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "deep-99",
			status: "in_progress",
		});
		mockInteractionsGet.mockResolvedValue({
			id: "deep-99",
			status: "completed",
			output_text: "Comprehensive report.",
			steps: [],
		});

		const started = await startDeepResearch({ userId: "user-A", query: "Compare IDR plans" });

		await expect(
			getDeepResearchStatus({ userId: "user-B", interactionId: started.interactionId }),
		).rejects.toBeInstanceOf(InteractionOwnershipError);
		await expect(
			getDeepResearchStatus({ userId: "user-A", interactionId: "deep-99" }),
		).rejects.toBeInstanceOf(InteractionOwnershipError);
		expect(mockInteractionsGet).not.toHaveBeenCalled();

		const owned = await getDeepResearchStatus({
			userId: "user-A",
			interactionId: started.interactionId,
		});
		expect(mockInteractionsGet).toHaveBeenCalledWith("deep-99");
		expect(owned.status).toBe("completed");
		expect(owned.report).toBe("Comprehensive report.");
	});

	it("flags low-confidence triage for human review", () => {
		const actions = deriveRoutedActions({
			documentCategory: "other_financial",
			categoryConfidence: 0.45,
			categoryProbabilities: {},
			containsBillingOrReportingError: { probability: 0.2, confidence: 0.8 },
			fcraDisputeViable: { probability: 0.1, confidence: 0.5 },
			taxDeductibleCandidate: { probability: 0.1, confidence: 0.8 },
			urgencyLevel: { score: 1, confidence: 0.7, legend: {} },
		});
		expect(actions.some((a) => a.id === "needs-human-review")).toBe(true);
	});

	it("lets a screen session respond to what it sees, and nothing else", async () => {
		mockAuthTokensCreate.mockResolvedValue({ name: "authTokens/screen" });
		await createLiveCoachSessionToken({ userId: "user-1", mode: "screen_copilot" });
		await createLiveCoachSessionToken({ userId: "user-1", mode: "live_transcribe" });
		const [screen, transcribe] = mockAuthTokensCreate.mock.calls.map(
			([request]) => request.config.liveConnectConstraints,
		);
		expect(screen.config.proactivity).toEqual({ proactiveAudio: true, proactiveVideo: true });
		expect(transcribe).toEqual({
			model: "gemini-3.5-transcribe-live",
			config: { responseModalities: ["TEXT"], inputAudioTranscription: {} },
		});
	});
});
