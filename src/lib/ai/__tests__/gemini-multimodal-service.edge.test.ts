import {
	analyzeCallOrPortalRecording,
	analyzeCreditEvidence,
	clearVaultForTest,
	generateFinancialPodcast,
	generateFinancialVisual,
	generateMorningInstrumentBrief,
	indexVaultArtifact,
	listVaultArtifacts,
	MAX_MEDIA_BYTES,
	runVerifiedFinancialSimulation,
	searchVaultArtifacts,
} from "../gemini-multimodal-service";

const mockInteractionsCreate = jest.fn();
const mockDecisionsCreate = jest.fn();
const mockEmbedContent = jest.fn();
const mockClientOptions = jest.fn();
const mockWarn = jest.fn();

jest.mock("@/lib/monitoring/logger", () => ({
	logger: { warn: (...args: unknown[]) => mockWarn(...args) },
}));

jest.mock("@google/genai", () => ({
	Modality: { AUDIO: "AUDIO", TEXT: "TEXT" },
	GoogleGenAI: function MockGoogleGenAI(options: unknown) {
		mockClientOptions(options);
		return {
			interactions: { create: (...args: unknown[]) => mockInteractionsCreate(...args) },
			decisions: { create: (...args: unknown[]) => mockDecisionsCreate(...args) },
			models: { embedContent: (...args: unknown[]) => mockEmbedContent(...args) },
		};
	},
}));

const b64 = Buffer.from("bytes").toString("base64");
const PROVIDER_SECRET = "SECRET-UPSTREAM-DETAIL";
const request = (n: number) => mockInteractionsCreate.mock.calls[n][0];

describe("gemini-multimodal-service edge behaviour", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = { ...originalEnv, GEMINI_API_KEY: "test-gemini-key" };
		mockInteractionsCreate.mockResolvedValue({ id: "i", output_text: "" });
		mockDecisionsCreate.mockResolvedValue({});
		mockEmbedContent.mockResolvedValue({ embeddings: [{ values: [1, 0] }] });
		clearVaultForTest();
	});

	afterAll(() => {
		process.env = originalEnv;
	});

	describe("morning brief", () => {
		it("requires at least one ticker", async () => {
			await expect(generateMorningInstrumentBrief({ tickers: ["  "] })).rejects.toThrow(
				"at least one ticker",
			);
			expect(mockInteractionsCreate).not.toHaveBeenCalled();
		});

		it("sends attachments by kind, caps tickers and URLs, and stores nothing", async () => {
			const tickers = Array.from({ length: 12 }, (_, i) => `t${i}`);
			const res = await generateMorningInstrumentBrief({
				tickers,
				focusPrompt: "dividends",
				catalystUrls: ["https://a", "https://b", "https://c", "https://d"],
				attachments: [
					{ kind: "csv", mimeType: "application/octet-stream", base64Data: b64 },
					{ kind: "document", mimeType: "application/pdf", base64Data: b64 },
					{ kind: "image", mimeType: "image/png", base64Data: b64, fileName: "c.png" },
				],
			});
			expect(res.tickers).toHaveLength(10);
			expect(res.model).toBe("gemini-4-hydrogen");
			expect(res.summary).toBe("Brief generated.");
			expect(res.catalysts).toBe("");
			expect(request(0).input.slice(1, 4)).toEqual([
				{ type: "document", data: b64, mime_type: "text/csv", resolution: "low" },
				{ type: "document", data: b64, mime_type: "application/pdf", resolution: "low" },
				{ type: "image", data: b64, mime_type: "image/png", resolution: "high" },
			]);
			expect(request(0).input[4].text).toContain("Analyst focus: dividends.");
			expect(request(0).generation_config.thinking_level).toBe("high");
			expect(request(1).tools).toEqual([{ type: "google_search" }, { type: "url_context" }]);
			expect(request(1).input).toContain("https://c.");
			expect(request(1).input).not.toContain("https://d");
			expect([request(0).store, request(1).store]).toEqual([false, false]);
		});

		it("rejects an attachment over the media limit, naming the file", async () => {
			await expect(
				generateMorningInstrumentBrief({
					tickers: ["A"],
					attachments: [
						{
							kind: "video",
							mimeType: "video/mp4",
							base64Data: Buffer.alloc(MAX_MEDIA_BYTES + 1).toString("base64"),
							fileName: "big.mp4",
						},
					],
				}),
			).rejects.toThrow("big.mp4 size must be between 1 byte and 20 MB");
		});

		it("collects code output and charts, ignoring malformed steps", async () => {
			mockInteractionsCreate.mockResolvedValueOnce({
				steps: [
					null,
					7,
					{ type: "code_execution_call" },
					{ type: "code_execution_call", arguments: { code: "x=1" } },
					{ type: "code_execution_result", result: "  " },
					{
						type: "code_execution_result",
						result: [
							{ type: "text", text: " " },
							{ type: "image" },
							{ type: "image", data: "QQ==" },
						],
					},
					{ type: "model_output", content: [{ type: "text" }, { type: "image", data: "Qg==" }] },
				],
			});
			const res = await generateMorningInstrumentBrief({ tickers: ["A"] });
			expect(res.codeBlocks).toEqual([{ language: "python", code: "x=1" }]);
			expect(res.stdoutBlocks).toEqual([]);
			expect(res.charts).toEqual([
				{ mimeType: "image/png", base64Data: "QQ==" },
				{ mimeType: "image/png", base64Data: "Qg==" },
			]);
			expect(res.triage).toBeNull();
		});

		it("cites each catalyst url once", async () => {
			mockInteractionsCreate
				.mockResolvedValueOnce({})
				.mockResolvedValueOnce({
					steps: [
						null,
						{ type: "model_output", content: [{}, { annotations: [
							{ type: "url_citation" },
							{ type: "url_citation", url: "https://s" },
							{ type: "url_citation", url: "https://s" },
						] }] },
					],
				});
			const res = await generateMorningInstrumentBrief({ tickers: ["A"] });
			expect(res.citations).toEqual([{ title: "https://s", url: "https://s" }]);
		});

		it("reports zero signal for omitted triage answers", async () => {
			mockDecisionsCreate.mockResolvedValue({ answers: {} });
			const res = await generateMorningInstrumentBrief({ tickers: ["A"] });
			expect(res.triage).toMatchObject({
				regimeConfidence: 0,
				materialCatalystDetected: { probability: 0, confidence: 0 },
				multiDocumentConflict: { probability: 0, confidence: 0 },
				attentionUrgency: { score: 0, confidence: 0 },
			});
		});

		it("warns without leaking the provider's error when triage fails", async () => {
			mockDecisionsCreate.mockRejectedValue(new Error(PROVIDER_SECRET));
			const res = await generateMorningInstrumentBrief({ tickers: ["A"] });
			expect(res.triage).toBeNull();
			expect(res.triageWarning).toBe("Market triage was unavailable for this brief.");
			expect(JSON.stringify(res)).not.toContain(PROVIDER_SECRET);
		});
	});

	describe("vault", () => {
		const index = (userId: string, title: string) =>
			indexVaultArtifact({ userId, title, modality: "text", summary: " s ", tags: [" a ", " "] });

		it("returns nothing and embeds nothing for an empty vault", async () => {
			await expect(searchVaultArtifacts({ userId: "u", query: "q" })).resolves.toEqual([]);
			expect(mockEmbedContent).not.toHaveBeenCalled();
		});

		it("never exposes owner or embedding, and trims summary and tags", async () => {
			const saved = await index("u", " Title ");
			expect(saved).toMatchObject({ title: "Title", summary: "s", tags: ["a"] });
			const [listed] = listVaultArtifacts("u");
			expect(Object.keys(listed).sort()).toEqual(["createdAt", "id", "modality", "summary", "tags", "title"]);
			expect(listVaultArtifacts("someone-else")).toEqual([]);
		});

		it("adds the file to the embedding when both data and type are given", async () => {
			await indexVaultArtifact({
				userId: "u",
				title: "t",
				modality: "image",
				summary: "s",
				mimeType: "image/png",
				base64Data: `data:image/png;base64,${b64}`,
			});
			expect(mockEmbedContent.mock.calls[0][0].contents[0].parts[1]).toEqual({
				inlineData: { data: b64, mimeType: "image/png" },
			});
		});

		it("ranks by similarity, accepts the single-embedding shape and clamps topK", async () => {
			mockEmbedContent.mockResolvedValueOnce({ embedding: { values: [0, 1] } });
			await index("u", "far");
			mockEmbedContent.mockResolvedValueOnce({ embeddings: [{ values: [1, 0] }] });
			await index("u", "near");
			mockEmbedContent.mockResolvedValueOnce({});
			await index("u", "unembedded");
			mockEmbedContent.mockResolvedValueOnce({ embedding: { values: [1, 0] } });
			const all = await searchVaultArtifacts({ userId: "u", query: "q" });
			expect(all.map((m) => m.title)[0]).toBe("near");
			expect(all.map((m) => m.similarity)).toEqual([1, 0, 0]);
			const one = await searchVaultArtifacts({ userId: "u", query: "q", topK: -3 });
			expect(one).toHaveLength(1);
		});

		it("scores zero rather than NaN when nothing was embedded", async () => {
			mockEmbedContent.mockResolvedValueOnce({ embeddings: [{ values: [0, 0] }] });
			await index("u", "zero");
			mockEmbedContent.mockResolvedValueOnce({});
			const [match] = await searchVaultArtifacts({ userId: "u", query: "q" });
			expect(match.similarity).toBe(0);
		});

		it("keeps at most 200 items per user", async () => {
			for (let i = 0; i <= 200; i++) await index("u", `item-${i}`);
			const items = listVaultArtifacts("u");
			expect(items).toHaveLength(200);
			expect(items.map((i) => i.title)).not.toContain("item-0");
		});

		it("evicts the oldest user once 500 users are held", async () => {
			for (let i = 0; i <= 500; i++) await index(`user-${i}`, "t");
			expect(listVaultArtifacts("user-0")).toEqual([]);
			expect(listVaultArtifacts("user-500")).toHaveLength(1);
		});
	});

	describe("credit evidence", () => {
		beforeEach(() => mockInteractionsCreate.mockResolvedValue({ output_text: "{}" }));

		const analyze = (over: Record<string, unknown> = {}) =>
			analyzeCreditEvidence({
				userId: "u",
				sourceMode: "bureau_pdf",
				mimeType: "application/pdf",
				base64Data: b64,
				...over,
			});

		it("sends a bureau PDF at low resolution, unstored, and indexes nothing by default", async () => {
			const res = await analyze({ fileName: "r.pdf", userNote: "check dates" });
			expect(request(0).store).toBe(false);
			expect(request(0).input[0]).toEqual({
				type: "document", data: b64, mime_type: "application/pdf", resolution: "low",
			});
			expect(request(0).input[1].text).toContain("Filename: r.pdf. User context: check dates.");
			expect(res.extraction).toMatchObject({
				summary: "No summary was returned.",
				fcraClockDaysRemaining: null,
				detectedAnomalies: [],
				statutoryAngles: [],
			});
			expect(res.triage).toBeNull();
			expect(res.triageModel).toBeNull();
			expect(res.vaultRecordId).toBeUndefined();
			expect(listVaultArtifacts("u")).toEqual([]);
		});

		it("fails, and saves nothing, when the model returns no JSON", async () => {
			mockInteractionsCreate.mockResolvedValue({ output_text: "plain words" });
			await expect(analyze({ indexIntoVault: true })).rejects.toThrow("did not return valid JSON");
			expect(listVaultArtifacts("u")).toEqual([]);
		});

		it("masks account numbers before showing or saving them", async () => {
			mockInteractionsCreate.mockResolvedValue({
				output_text: JSON.stringify({ summary: "Card 4111-1111-1111-1111 is late.", accountLast4: "4111111111111111" }),
			});
			const res = await analyze({ indexIntoVault: true });
			expect(res.extraction.summary).toBe("Card ••••1111 is late.");
			expect(res.extraction.accountLast4).toBe("1111");
			expect(JSON.stringify(listVaultArtifacts("u"))).not.toContain("4111");
		});

		it("does not tag a saved document with a category the model never gave", async () => {
			mockDecisionsCreate.mockResolvedValue({ answers: {} });
			const res = await analyze({ indexIntoVault: true });
			expect(res.triage).toMatchObject({ discrepancyType: "unclear" });
			expect(listVaultArtifacts("u")[0].tags).toEqual(["bureau_pdf"]);
		});

		it("reports zero signal for omitted triage answers", async () => {
			mockDecisionsCreate.mockResolvedValue({ answers: {} });
			const res = await analyze();
			expect(res.triage).toMatchObject({
				discrepancyConfidence: 0,
				fcra611ClockTriggered: { probability: 0, confidence: 0 },
				movEscalationCandidate: { probability: 0, confidence: 0 },
				urgency: { score: 0, confidence: 0 },
			});
		});

		it("still indexes, without a triage tag, when triage fails", async () => {
			mockDecisionsCreate.mockRejectedValue(new Error(PROVIDER_SECRET));
			const res = await analyze({ indexIntoVault: true });
			expect(res.triageWarning).toBe("Automatic categorization was unavailable for this document.");
			expect(JSON.stringify(res)).not.toContain(PROVIDER_SECRET);
			expect(listVaultArtifacts("u")[0]).toMatchObject({
				title: "Credit Evidence Artifact",
				modality: "document",
				tags: ["bureau_pdf"],
			});
		});
	});

	describe("podcast", () => {
		const audio = { output_audio: { data: "QUJD" } };
		const script = (body: unknown) => ({ output_text: JSON.stringify(body) });

		const twoTurns = script({
			turns: [
				{ speaker: "Maya", text: "Hi", estimatedSeconds: 4 },
				{ speaker: "Devon", text: "Hello", estimatedSeconds: 6 },
			],
		});

		it.each([
			["not JSON", { output_text: "not json" }, "did not return valid JSON"],
			["without turns", script({ turns: [] }), "came back empty"],
			["with only blank turns", script({ turns: [{ speaker: "Maya", text: " " }] }), "came back empty"],
		])("records no audio for a script that is %s", async (_label, reply, message) => {
			mockInteractionsCreate.mockResolvedValueOnce(reply);
			await expect(generateFinancialPodcast({ topic: "T" })).rejects.toThrow(message);
			expect(mockInteractionsCreate).toHaveBeenCalledTimes(1);
		});

		it("uses the chosen voices and stores nothing", async () => {
			mockInteractionsCreate.mockResolvedValueOnce(twoTurns).mockResolvedValueOnce(audio);
			const res = await generateFinancialPodcast({
				topic: "Budgets",
				financialContext: "income 5k",
				tone: "analytical",
				hostVoices: { hostA: "Puck", hostB: "Aoede" },
			});
			expect(res.title).toBe("Budgets");
			expect(res.turns.map((t) => t.speaker)).toEqual(["Maya", "Devon"]);
			expect(res.totalDurationSeconds).toBe(10);
			expect(res.audioMimeType).toBe("audio/wav");
			expect(request(0).input[0].text).toContain("User financial summary context: income 5k.");
			expect(request(1).generation_config.speech_config).toEqual([
				{ speaker: "Maya", voice: "Puck" },
				{ speaker: "Devon", voice: "Aoede" },
			]);
			expect([request(0).store, request(1).store]).toEqual([false, false]);
		});

		it("normalizes bad turns and annotates byte offsets for spoken lines only", async () => {
			mockInteractionsCreate
				.mockResolvedValueOnce(
					script({ turns: [{ speaker: "Other", text: " café ", estimatedSeconds: -1 }, { speaker: "Devon" }] }),
				)
				.mockResolvedValueOnce(audio);
			const res = await generateFinancialPodcast({ topic: "T" });
			expect(res.turns[0]).toEqual({ speaker: "Maya", style: "natural", text: "café", estimatedSeconds: 6 });
			expect(res.summary).toBe("Audio briefing on T");
			const [block] = request(1).input;
			expect(block.text).toBe("Maya: café\n");
			expect(block.annotations).toEqual([
				expect.objectContaining({ start_index: 0, end_index: Buffer.byteLength("Maya: café\n") }),
			]);
		});

		it("finds audio inside the steps when there is no top-level audio", async () => {
			mockInteractionsCreate.mockResolvedValueOnce(twoTurns).mockResolvedValueOnce({
				steps: [
					{ type: "thought" },
					{ type: "model_output", content: [{ type: "text" }, { type: "audio", data: "WFla" }] },
				],
			});
			const res = await generateFinancialPodcast({ topic: "T" });
			expect(res).toMatchObject({ audioBase64: "WFla", audioMimeType: "audio/wav" });
		});

		it("fails rather than returning a silent episode", async () => {
			mockInteractionsCreate.mockResolvedValueOnce(twoTurns).mockResolvedValue({});
			await expect(generateFinancialPodcast({ topic: "T" })).rejects.toThrow(
				"did not return an audio payload",
			);
		});
	});

	describe("simulator", () => {
		const ran = [
			{ type: "code_execution_call", arguments: { code: "print(1)" } },
			{ type: "code_execution_result", result: "1" },
		];
		beforeEach(() =>
			mockInteractionsCreate.mockResolvedValue({ id: "i", output_text: "One.", steps: ran }),
		);

		it.each([
			["no code ran", { output_text: "You save $900.", steps: [] }, "ran no code"],
			["the code produced nothing", { output_text: "You save $900.", steps: ran.slice(0, 1) }, "ran no code"],
			["there is no answer", { output_text: "", steps: ran }, "returned no answer"],
		])("fails when %s", async (_label, reply, message) => {
			mockInteractionsCreate.mockResolvedValue(reply);
			await expect(
				runVerifiedFinancialSimulation({ userId: "u", scenarioType: "custom", prompt: "p" }),
			).rejects.toThrow(message);
		});

		it("sends an image attachment as an image and does not keep the run", async () => {
			const res = await runVerifiedFinancialSimulation({
				userId: "u",
				scenarioType: "credit_utilization",
				prompt: "p",
				attachment: { mimeType: "image/png", base64Data: b64 },
			});
			expect(request(0).input[1]).toEqual({ type: "image", data: b64, mime_type: "image/png" });
			expect(request(0).store).toBe(false);
			expect(res.interactionId).toBeNull();
			expect(res.answer).toBe("One.");
		});

		it("keeps a run without a file so it can be continued", async () => {
			await runVerifiedFinancialSimulation({ userId: "u", scenarioType: "custom", prompt: "p" });
			expect(request(0).store).toBe(true);
			expect(request(0).previous_interaction_id).toBeUndefined();
		});
	});

	describe("visual studio", () => {
		it("uses v1beta with a long timeout, forwards at most 14 references and stores nothing", async () => {
			mockInteractionsCreate.mockResolvedValue({ output_image: { data: "QQ==" } });
			const res = await generateFinancialVisual({
				preset: "goal_poster",
				prompt: "house",
				referenceImages: Array.from({ length: 16 }, () => ({ mimeType: "image/png" as const, base64Data: b64 })),
			});
			expect(mockClientOptions).toHaveBeenCalledWith({
				apiKey: "test-gemini-key",
				httpOptions: { apiVersion: "v1beta", timeout: 300000 },
			});
			expect(request(0).input).toHaveLength(15);
			expect(request(0).store).toBe(false);
			expect(request(0).response_format).toEqual({
				type: "image", mime_type: "image/png", aspect_ratio: "3:4", image_size: "2K",
			});
			expect(res).toMatchObject({ imageMimeType: "image/png", caption: "goal poster generated." });
		});

		it("forces a badge to 1:1 and takes an untyped step image as PNG", async () => {
			mockInteractionsCreate.mockResolvedValue({
				steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text" }, { type: "image", data: "Qg==" }] }],
			});
			const res = await generateFinancialVisual({
				preset: "milestone_badge", prompt: "p", aspectRatio: "16:9", imageSize: "4K",
			});
			expect(res).toMatchObject({ aspectRatio: "1:1", imageSize: "4K", imageBase64: "Qg==", imageMimeType: "image/png" });
		});

		it("fails when no image or SVG comes back", async () => {
			mockInteractionsCreate.mockResolvedValue({});
			await expect(
				generateFinancialVisual({ preset: "svg_infographic", prompt: "p" }),
			).rejects.toThrow("did not return an image or SVG output");
		});
	});

	describe("call and portal shield", () => {
		beforeEach(() => mockInteractionsCreate.mockResolvedValue({ output_text: "{}" }));

		const audio = (over: Record<string, unknown> = {}) =>
			analyzeCallOrPortalRecording({ mediaKind: "audio", mimeType: "audio/wav", base64Data: b64, ...over });

		it("merges custom vocabulary and defaults missing extraction fields", async () => {
			const res = await audio({
				customVocabulary: [" Acme ", "FCRA", " "],
				transcriptionMode: "verbatim",
				counterparty: "Acme",
				fileName: "c.wav",
			});
			const config = request(0).generation_config.transcription_config;
			expect(config.mode).toBe("verbatim");
			expect(config.custom_vocabulary).toContain("Acme");
			expect(config.custom_vocabulary.filter((w: string) => w === "FCRA")).toHaveLength(1);
			expect(config.custom_vocabulary).not.toContain("");
			expect(request(1).input).toContain("Counterparty: Acme.");
			expect([request(0).store, request(1).store]).toEqual([false, false]);
			expect(res.extraction).toEqual({
				summary: "No summary was returned.", speakers: [], promisedTerms: [],
				referenceNumbers: [], keyDates: [], followUpActions: [],
			});
		});

		it("fails when the recording has no speech in it", async () => {
			mockInteractionsCreate.mockResolvedValue({ output_text: "  " });
			await expect(audio()).rejects.toThrow("No speech was found in the recording");
			expect(mockInteractionsCreate).toHaveBeenCalledTimes(1);
		});

		it("masks spoken card numbers but keeps reference numbers whole", async () => {
			mockInteractionsCreate
				.mockResolvedValueOnce({ output_text: "My card is 4111 1111 1111 1111. Confirmation 123456789012." })
				.mockResolvedValueOnce({
					output_text: JSON.stringify({ summary: "s", referenceNumbers: ["123456789012"] }),
				});
			const res = await audio();
			expect(res.transcript).toBe("My card is ••••1111. Confirmation ••••9012.");
			expect(request(1).input).toContain("123456789012");
			expect(res.extraction.referenceNumbers).toEqual(["123456789012"]);
		});

		it("uses the summary as a screen recording's transcript and defaults missing fields", async () => {
			mockInteractionsCreate.mockResolvedValue({ output_text: '{"summary":"seen on screen"}' });
			const res = await analyzeCallOrPortalRecording({
				mediaKind: "video", mimeType: "video/mp4", base64Data: b64, counterparty: "Lender",
			});
			expect(res.transcript).toBe("seen on screen");
			expect(res.extraction.summary).toBe("seen on screen");
			expect(res.extraction.followUpActions).toEqual([]);
			expect(request(0).input[1].text).toContain("Portal / Counterparty: Lender.");
			expect(request(0).store).toBe(false);
		});

		it("reports zero signal for omitted triage answers", async () => {
			mockDecisionsCreate.mockResolvedValue({ answers: {} });
			const res = await audio();
			expect(res.triage).toMatchObject({
				categoryConfidence: 0,
				possibleFdcpaSignal: { probability: 0, confidence: 0 },
				possibleFcraDisputeSignal: { probability: 0, confidence: 0 },
				hiddenFeeOrMisrepresentation: { probability: 0, confidence: 0 },
				urgency: { score: 0, confidence: 0 },
			});
		});

		it("warns without leaking the provider's error when triage fails", async () => {
			mockDecisionsCreate.mockRejectedValue(new Error(PROVIDER_SECRET));
			const res = await audio();
			expect(res.triage).toBeNull();
			expect(res.triageWarning).toBe("Automatic call checks were unavailable for this recording.");
			expect(JSON.stringify(res)).not.toContain(PROVIDER_SECRET);
		});
	});
});
