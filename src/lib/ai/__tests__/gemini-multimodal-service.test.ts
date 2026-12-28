import { GeminiConfigurationError } from "../gemini-intelligence-service";
import { InteractionOwnershipError, sealInteractionId } from "../interaction-handle";
import {
	analyzeCallOrPortalRecording,
	analyzeCreditEvidence,
	clearVaultForTest,
	generateFinancialPodcast,
	generateFinancialVisual,
	generateMorningInstrumentBrief,
	indexVaultArtifact,
	runVerifiedFinancialSimulation,
	searchVaultArtifacts,
} from "../gemini-multimodal-service";

const mockInteractionsCreate = jest.fn();
const mockDecisionsCreate = jest.fn();
const mockEmbedContent = jest.fn();

jest.mock("@google/genai", () => ({
	Modality: { AUDIO: "AUDIO", TEXT: "TEXT" },
	GoogleGenAI: function MockGoogleGenAI() {
		return {
			interactions: {
				create: (...args: unknown[]) => mockInteractionsCreate(...args),
			},
			decisions: {
				create: (...args: unknown[]) => mockDecisionsCreate(...args),
			},
			models: {
				embedContent: (...args: unknown[]) => mockEmbedContent(...args),
			},
		};
	},
}));

describe("gemini-multimodal-service", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = { ...originalEnv, GEMINI_API_KEY: "test-gemini-key" };
		mockInteractionsCreate.mockReset();
		mockDecisionsCreate.mockReset();
		mockEmbedContent.mockReset();
		clearVaultForTest();
	});

	afterAll(() => {
		process.env = originalEnv;
	});

	it("throws GeminiConfigurationError when GEMINI_API_KEY is missing", async () => {
		delete process.env.GEMINI_API_KEY;
		delete process.env.GOOGLE_API_KEY;
		await expect(
			generateMorningInstrumentBrief({ tickers: ["AAPL"] }),
		).rejects.toBeInstanceOf(GeminiConfigurationError);
	});

	it("generates Morning Instrument Brief with agentic video, code_execution, separate google_search, and Decision 1 triage", async () => {
		mockInteractionsCreate
			.mockResolvedValueOnce({
				id: "brief-1",
				output_text: "Probabilistic AAPL volatility cone computed.",
				steps: [
					{
						type: "code_execution_call",
						arguments: { language: "python", code: "print('sharpe=1.42')" },
					},
					{
						type: "code_execution_result",
						result: [
							{ type: "text", text: "sharpe=1.42" },
							{ type: "image", mime_type: "image/png", data: "Y2hhcnQ=" },
						],
					},
				],
			})
			.mockResolvedValueOnce({
				id: "cat-1",
				output_text: "Earnings call scheduled next week.",
				steps: [
					{
						type: "model_output",
						content: [
							{
								type: "text",
								annotations: [
									{
										type: "url_citation",
										title: "SEC EDGAR",
										url: "https://www.sec.gov",
									},
								],
							},
						],
					},
				],
			});

		mockDecisionsCreate.mockResolvedValue({
			answers: {
				volatility_regime: {
					type: "choice",
					choice: "elevated_event_risk",
					confidence: 0.87,
				},
				material_catalyst_detected: {
					type: "noul",
					noul: 0.91,
					confidence: 0.88,
				},
				multi_document_conflict: {
					type: "noul",
					noul: 0.14,
					confidence: 0.82,
				},
				attention_urgency: { type: "score", score: 3, confidence: 0.84 },
			},
		});

		const res = await generateMorningInstrumentBrief({
			tickers: ["aapl"],
			escalateToCarbon: true,
			attachments: [
				{
					kind: "video",
					mimeType: "video/mp4",
					base64Data: Buffer.from("video-bytes").toString("base64"),
				},
			],
		});

		expect(res.model).toBe("gemini-4-carbon");
		expect(res.tickers).toEqual(["AAPL"]);
		expect(res.charts).toHaveLength(1);
		expect(res.citations[0].url).toBe("https://www.sec.gov");
		expect(res.triage?.volatilityRegime).toBe("elevated_event_risk");

		const firstCall = mockInteractionsCreate.mock.calls[0][0] as {
			model: string;
			tools: Array<{ type: string }>;
			generation_config: { thinking_level: string };
			input: Array<{ type: string; processing?: string }>;
		};
		expect(firstCall.model).toBe("gemini-4-carbon");
		expect(firstCall.tools).toEqual([{ type: "code_execution" }]);
		expect(firstCall.generation_config.thinking_level).toBe("medium");
		expect(firstCall.input.some((b) => b.processing === "agentic")).toBe(true);

		const secondCall = mockInteractionsCreate.mock.calls[1][0] as {
			tools: Array<{ type: string }>;
		};
		expect(secondCall.tools).toEqual([{ type: "google_search" }]);
	});

	it("uses dual-resolution (low for bureau PDF, high for physical mail) and enforces per-user vault isolation", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "ev-1",
			output_text: JSON.stringify({
				summary: "USPS postmarked Nov 12 collector letter.",
				bureauOrCollector: "Apex Recovery",
				postmarkDate: "2026-11-12",
				responseDeadlineDate: "2026-12-12",
				fcraClockDaysRemaining: 10,
				accountLast4: "8812",
				detectedAnomalies: ["DOFD mismatch"],
				statutoryAngles: ["FCRA Section 611"],
				recommendedNextStep: "Prepare MOV packet.",
			}),
		});
		mockDecisionsCreate.mockResolvedValue({
			answers: {
				discrepancy_type: {
					type: "choice",
					choice: "re_aging_dofd",
					confidence: 0.9,
				},
				fcra_611_clock_triggered: { type: "noul", noul: 0.92, confidence: 0.9 },
				mov_escalation_candidate: { type: "noul", noul: 0.85, confidence: 0.88 },
				urgency: { type: "score", score: 3, confidence: 0.89 },
			},
		});
		mockEmbedContent.mockResolvedValue({
			embeddings: [{ values: [0.9, 0.1, 0.0] }],
		});

		const mailRes = await analyzeCreditEvidence({
			userId: "user-a",
			sourceMode: "physical_mail_photo",
			mimeType: "image/jpeg",
			base64Data: Buffer.from("photo").toString("base64"),
			indexIntoVault: true,
		});

		expect(mailRes.resolutionUsed).toBe("high");
		expect(mockInteractionsCreate.mock.calls[0][0].store).toBe(false);
		expect(mailRes.vaultRecordId).toBeTruthy();

		// Index a second record for user-b and ensure user-a search never sees user-b
		mockEmbedContent.mockResolvedValueOnce({
			embeddings: [{ values: [1.0, 0.0, 0.0] }],
		});
		await indexVaultArtifact({
			userId: "user-b",
			title: "User B Private Receipt",
			modality: "text",
			summary: "Private user B data",
		});

		mockEmbedContent.mockResolvedValueOnce({
			embeddings: [{ values: [0.95, 0.05, 0.0] }],
		});
		const matchesForUserA = await searchVaultArtifacts({
			userId: "user-a",
			query: "postmark letter",
		});

		expect(matchesForUserA).toHaveLength(1);
		expect(matchesForUserA[0].title).toBe("Apex Recovery");
	});

	it("generates chart-aware 2-host financial podcast WAV via gemini-3.8-flash-tts", async () => {
		mockInteractionsCreate
			.mockResolvedValueOnce({
				id: "script-1",
				output_text: JSON.stringify({
					title: "Refinance Crossover Briefing",
					summary: "Month 14 breakeven walk-through.",
					turns: [
						{
							speaker: "Maya",
							style: "warm",
							text: "Look at month 14 on your refinance chart.",
							estimatedSeconds: 5,
						},
						{
							speaker: "Devon",
							style: "analytical",
							text: "Closing costs break even right after month 14.",
							estimatedSeconds: 6,
						},
					],
				}),
			})
			.mockResolvedValueOnce({
				id: "tts-1",
				output_audio: {
					data: "UklGRg==",
					mime_type: "audio/wav",
				},
			});

		const res = await generateFinancialPodcast({
			topic: "Refinance Breakeven",
			chartImage: {
				mimeType: "image/png",
				base64Data: Buffer.from("png").toString("base64"),
			},
		});

		expect(res.audioMimeType).toBe("audio/wav");
		expect(res.audioBase64).toBe("UklGRg==");
		expect(res.turns).toHaveLength(2);
		expect(res.ttsModel).toBe("gemini-3.8-flash-tts");

		const ttsArgs = mockInteractionsCreate.mock.calls[1][0] as {
			model: string;
			response_modalities: string[];
			input: Array<{ annotations?: Array<{ type: string; speaker: string }> }>;
		};
		expect(ttsArgs.model).toBe("gemini-3.8-flash-tts");
		expect(ttsArgs.response_modalities).toEqual(["audio"]);
		expect(ttsArgs.input[0].annotations?.[0].type).toBe("speech_metadata");
	});

	it("runs verified quantitative simulation with HIGH thinking, code_execution, and previousInteractionId", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "sim-42",
			output_text: "Avalanche saves $1,140 in interest.",
			steps: [
				{
					type: "code_execution_call",
					arguments: { language: "python", code: "interest_saved = 1140" },
				},
				{
					type: "code_execution_result",
					result: "interest_saved=1140",
				},
				{
					type: "model_output",
					content: [
						{ type: "image", mime_type: "image/png", data: "cG5n" },
					],
				},
			],
		});

		const res = await runVerifiedFinancialSimulation({
			userId: "user-a",
			scenarioType: "debt_payoff",
			prompt: "Compare avalanche vs snowball with $350 extra",
			previousInteractionId: sealInteractionId("sim-41", "user-a", "test-gemini-key"),
		});

		expect(res.interactionId).toBe(sealInteractionId("sim-42", "user-a", "test-gemini-key"));
		expect(res.codeBlocks).toHaveLength(1);
		expect(res.stdoutBlocks).toEqual(["interest_saved=1140"]);
		expect(res.charts).toHaveLength(1);

		const call = mockInteractionsCreate.mock.calls[0][0] as {
			previous_interaction_id?: string;
			generation_config: { thinking_level: string };
		};
		expect(call.previous_interaction_id).toBe("sim-41");
		expect(call.generation_config.thinking_level).toBe("high");
	});

	it("does not continue another user's simulation", async () => {
		await expect(
			runVerifiedFinancialSimulation({
				userId: "user-b",
				scenarioType: "custom",
				prompt: "Continue",
				previousInteractionId: sealInteractionId("sim-41", "user-a", "test-gemini-key"),
			}),
		).rejects.toBeInstanceOf(InteractionOwnershipError);
		expect(mockInteractionsCreate).not.toHaveBeenCalled();
	});

	it("does not keep a simulation that has a file attached", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "sim-50",
			output_text: "ok",
			steps: [
				{ type: "code_execution_call", arguments: { code: "print(1)" } },
				{ type: "code_execution_result", result: "1" },
			],
		});
		const res = await runVerifiedFinancialSimulation({
			userId: "user-a",
			scenarioType: "custom",
			prompt: "Use my statement",
			attachment: { mimeType: "application/pdf", base64Data: "JVBERi0=" },
		});
		expect(res.interactionId).toBeNull();
		expect(mockInteractionsCreate.mock.calls[0][0].store).toBe(false);
	});

	it("generates layered SVG and transparent PNG badge with gemini-nano-banana-3 without max_output_tokens", async () => {
		const svgBytes = Buffer.from("<svg><g id='layer1'/></svg>", "utf8").toString(
			"base64",
		);
		mockInteractionsCreate.mockResolvedValueOnce({
			id: "vis-svg",
			output_text: "Layered roadmap SVG created.",
			steps: [
				{
					type: "model_output",
					content: [
						{ type: "image", mime_type: "image/svg+xml", data: svgBytes },
						{ type: "image", mime_type: "image/png", data: "cG5n" },
					],
				},
			],
		});

		const svgRes = await generateFinancialVisual({
			preset: "svg_infographic",
			prompt: "Emergency fund roadmap",
		});

		expect(svgRes.svgMarkup).toContain("<svg>");
		expect(svgRes.imageBase64).toBe("cG5n");
		const svgCall = mockInteractionsCreate.mock.calls[0][0] as {
			model: string;
			generation_config: Record<string, unknown>;
		};
		expect(svgCall.model).toBe("gemini-nano-banana-3");
		expect(svgCall.generation_config.max_output_tokens).toBeUndefined();
		expect(svgCall.generation_config.image_config).toEqual({
			task: "svg_layering",
		});

		mockInteractionsCreate.mockResolvedValueOnce({
			id: "vis-badge",
			output_image: { data: "YmFkZ2U=", mime_type: "image/png" },
			steps: [],
		});

		const badgeRes = await generateFinancialVisual({
			preset: "milestone_badge",
			prompt: "Debt free emblem",
		});
		expect(badgeRes.imageBase64).toBe("YmFkZ2U=");
		const badgeCall = mockInteractionsCreate.mock.calls[1][0] as {
			response_format: { background?: string };
		};
		expect(badgeCall.response_format.background).toBe("transparent");
	});

	it("analyzes call audio with gemini-3.5-transcribe and portal video with agentic processing", async () => {
		mockInteractionsCreate
			.mockResolvedValueOnce({
				id: "tr-1",
				output_text: "Speaker 1: We will waive the late fee if paid Friday.",
			})
			.mockResolvedValueOnce({
				id: "ext-1",
				output_text: JSON.stringify({
					summary: "Collector agreed to waive $35 late fee.",
					speakers: ["Speaker 1"],
					promisedTerms: ["Late fee waiver on Friday payment"],
					referenceNumbers: ["REF-991"],
					keyDates: ["Friday"],
					followUpActions: ["Confirm written waiver"],
				}),
			});
		mockDecisionsCreate.mockResolvedValue({
			answers: {
				call_category: {
					type: "choice",
					choice: "debt_collector",
					confidence: 0.91,
				},
				possible_fdcpa_signal: { type: "noul", noul: 0.72, confidence: 0.8 },
				possible_fcra_dispute_signal: {
					type: "noul",
					noul: 0.3,
					confidence: 0.75,
				},
				hidden_fee_or_misrepresentation: {
					type: "noul",
					noul: 0.45,
					confidence: 0.78,
				},
				urgency: { type: "score", score: 2, confidence: 0.8 },
			},
		});

		const audioRes = await analyzeCallOrPortalRecording({
			mediaKind: "audio",
			mimeType: "audio/mp3",
			base64Data: Buffer.from("mp3data").toString("base64"),
		});
		expect(audioRes.transcriptionModel).toBe("gemini-3.5-transcribe");
		expect(audioRes.extraction.referenceNumbers).toEqual(["REF-991"]);
		expect(audioRes.triage?.callCategory).toBe("debt_collector");

		mockInteractionsCreate.mockResolvedValueOnce({
			id: "vid-1",
			output_text: JSON.stringify({
				summary: "Portal discloses $12 convenience fee on final step.",
				speakers: [],
				promisedTerms: ["$12 ACH convenience fee"],
				referenceNumbers: [],
				keyDates: [],
				followUpActions: ["Use mail payment to avoid convenience fee"],
			}),
		});
		mockDecisionsCreate.mockResolvedValueOnce({ answers: {} });

		const videoRes = await analyzeCallOrPortalRecording({
			mediaKind: "video",
			mimeType: "video/mp4",
			base64Data: Buffer.from("mp4data").toString("base64"),
		});
		expect(videoRes.transcriptionModel).toBeNull();
		const videoCall = mockInteractionsCreate.mock.calls[2][0] as {
			input: Array<{ processing?: string }>;
		};
		expect(videoCall.input[0].processing).toBe("agentic");
	});
});
