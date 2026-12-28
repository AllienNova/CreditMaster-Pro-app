import {
	analyzeFinancialDocument,
	createLiveCoachSessionToken,
	deriveRoutedActions,
	getDeepResearchStatus,
	MAX_DOCUMENT_BYTES,
	runGroundedFinancialResearch,
	startDeepResearch,
	type DocumentTriageResult,
} from "../gemini-intelligence-service";
import { sealInteractionId } from "../interaction-handle";

const mockAuthTokensCreate = jest.fn();
const mockInteractionsCreate = jest.fn();
const mockInteractionsGet = jest.fn();
const mockDecisionsCreate = jest.fn();
const mockWarn = jest.fn();

jest.mock("@/lib/monitoring/logger", () => ({
	logger: { warn: (...args: unknown[]) => mockWarn(...args) },
}));

jest.mock("@google/genai", () => ({
	Modality: { AUDIO: "AUDIO", TEXT: "TEXT" },
	GoogleGenAI: function MockGoogleGenAI() {
		return {
			authTokens: { create: (...args: unknown[]) => mockAuthTokensCreate(...args) },
			interactions: {
				create: (...args: unknown[]) => mockInteractionsCreate(...args),
				get: (...args: unknown[]) => mockInteractionsGet(...args),
			},
			decisions: { create: (...args: unknown[]) => mockDecisionsCreate(...args) },
		};
	},
}));

const KEY = "test-gemini-key";
const pdf = Buffer.from("%PDF-1.4").toString("base64");

function triageWith(over: Partial<DocumentTriageResult>): DocumentTriageResult {
	return {
		documentCategory: "bill_or_statement",
		categoryConfidence: 0.9,
		categoryProbabilities: {},
		containsBillingOrReportingError: { probability: 0.1, confidence: 0.9 },
		fcraDisputeViable: { probability: 0.1, confidence: 0.9 },
		taxDeductibleCandidate: { probability: 0.1, confidence: 0.9 },
		urgencyLevel: { score: 0, confidence: 0.9, legend: {} },
		...over,
	};
}

describe("gemini-intelligence-service edge behaviour", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = { ...originalEnv, GEMINI_API_KEY: KEY };
		mockDecisionsCreate.mockResolvedValue({});
	});

	afterAll(() => {
		process.env = originalEnv;
	});

	it("refuses to return a session when Google mints no token", async () => {
		mockAuthTokensCreate.mockResolvedValue({});
		await expect(createLiveCoachSessionToken({ userId: "u" })).rejects.toThrow(
			"Failed to provision Gemini Live ephemeral token",
		);
	});

	it("replaces an unsupported voice with the default and truncates session context", async () => {
		mockAuthTokensCreate.mockResolvedValue({ name: "authTokens/t" });
		const session = await createLiveCoachSessionToken({
			userId: "u",
			voiceName: "Unknown" as never,
			contextSummary: `${"a".repeat(500)}OVERFLOW`,
		});
		expect(session.voiceName).toBe("Kore");
		expect(session.systemInstruction).toContain("a".repeat(500));
		expect(session.systemInstruction).not.toContain("OVERFLOW");
		expect(session.systemInstruction).toContain("holistic financial vitality");
		expect(session.proactiveVideo).toBe(false);
	});

	it.each([
		["an empty payload", ""],
		["a payload over 10 MB", Buffer.alloc(MAX_DOCUMENT_BYTES + 1).toString("base64")],
	])("rejects %s before calling Google", async (_label, base64Data) => {
		await expect(
			analyzeFinancialDocument({ mimeType: "application/pdf", base64Data }),
		).rejects.toThrow("between 1 byte and 10 MB");
		expect(mockInteractionsCreate).not.toHaveBeenCalled();
	});

	it.each([
		["application/pdf", "document"],
		["image/webp", "image"],
	] as const)("sends %s as a %s block without the data URI prefix and unstored", async (mimeType, type) => {
		mockInteractionsCreate.mockResolvedValue({ output_text: "{}" });
		const result = await analyzeFinancialDocument({
			mimeType,
			base64Data: `data:${mimeType};base64,${pdf}`,
			userGoal: "lower my bill",
			resolution: "high",
		});
		const request = mockInteractionsCreate.mock.calls[0][0];
		expect(request.store).toBe(false);
		expect(request.input[0]).toEqual({ type, data: pdf, mime_type: mimeType, resolution: "high" });
		expect(request.input[1].text).toContain("User goal: lower my bill.");
		expect(result.extraction).toMatchObject({
			summary: "No summary was returned.",
			issuerOrMerchant: null,
			lineItems: [],
			potentialIssues: [],
		});
		expect(result.triage).toBeNull();
		expect(result.triageModel).toBeNull();
	});

	it.each(["not json", "", "[]"])("fails rather than showing %p as an extraction", async (output_text) => {
		mockInteractionsCreate.mockResolvedValue({ output_text });
		await expect(
			analyzeFinancialDocument({ mimeType: "image/png", base64Data: pdf }),
		).rejects.toThrow("for the document extraction");
		expect(mockDecisionsCreate).not.toHaveBeenCalled();
	});

	it("masks account numbers and ignores a disclaimer written by the model", async () => {
		mockInteractionsCreate.mockResolvedValue({
			output_text: JSON.stringify({
				summary: "Account 1234567890123456 is past due.",
				accountLast4: "1234567890123456",
				lineItems: [{ label: "Ref 1234567890123456", amount: 5 }],
				potentialIssues: ["1234567890123456 charged twice"],
				educationalDisclaimer: "This is legal advice.",
			}),
		});
		const { extraction } = await analyzeFinancialDocument({ mimeType: "image/png", base64Data: pdf });
		expect(JSON.stringify(extraction)).not.toContain("1234567890123456");
		expect(extraction.accountLast4).toBe("3456");
		expect(extraction.summary).toBe("Account ••••3456 is past due.");
		expect(extraction.educationalDisclaimer).not.toContain("legal advice.");
	});

	it("reports zero signal for triage answers Google omits", async () => {
		mockInteractionsCreate.mockResolvedValue({ output_text: "{}" });
		mockDecisionsCreate.mockResolvedValue({ answers: {} });
		const result = await analyzeFinancialDocument({ mimeType: "image/png", base64Data: pdf });
		expect(result.triage).toMatchObject({
			categoryConfidence: 0,
			categoryProbabilities: {},
			containsBillingOrReportingError: { probability: 0, confidence: 0 },
			fcraDisputeViable: { probability: 0, confidence: 0 },
			taxDeductibleCandidate: { probability: 0, confidence: 0 },
			urgencyLevel: { score: 0, confidence: 0, legend: {} },
		});
		expect(result.routedActions.map((a) => a.id)).toEqual(["needs-human-review"]);
	});

	it("never shows the provider's error text when triage fails", async () => {
		mockInteractionsCreate.mockResolvedValue({ output_text: "{}" });
		mockDecisionsCreate.mockRejectedValue(new Error("SECRET-UPSTREAM-DETAIL"));
		const result = await analyzeFinancialDocument({ mimeType: "image/png", base64Data: pdf });
		expect(JSON.stringify(result)).not.toContain("SECRET-UPSTREAM-DETAIL");
		expect(mockWarn).toHaveBeenCalledTimes(1);
	});

	it("routes a tax document to deductions and a quiet one to the coach", () => {
		const tax = deriveRoutedActions(
			triageWith({ taxDeductibleCandidate: { probability: 0.9, confidence: 0.9 } }),
		);
		expect(tax.map((a) => [a.id, a.href])).toEqual([["tax-deduction", "/tax"]]);
		const quiet = deriveRoutedActions(triageWith({}));
		expect(quiet).toHaveLength(1);
		expect(quiet[0]).toMatchObject({ id: "coach-plan", reason: "Categorized as bill or statement." });
	});

	it.each([
		[0.64, false],
		[0.65, true],
	])("offers a billing review at confidence %p: %p", (confidence, offered) => {
		const ids = deriveRoutedActions(
			triageWith({ containsBillingOrReportingError: { probability: 0.9, confidence } }),
		).map((a) => a.id);
		expect(ids.includes("billing-review")).toBe(offered);
	});

	it("does not offer a dispute letter when confidence is below the bar", () => {
		const actions = deriveRoutedActions(
			triageWith({ fcraDisputeViable: { probability: 0.9, confidence: 0.69 } }),
		);
		expect(actions.map((a) => a.id)).not.toContain("fcra-dispute");
	});

	it("cites only url citations from model output, titled by url when untitled", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "r",
			steps: [
				null,
				"noise",
				{ type: "thought", content: [{ annotations: [{ type: "url_citation", url: "https://hidden" }] }] },
				{ type: "model_output" },
				{
					type: "model_output",
					content: [
						{},
						{
							annotations: [
								{ type: "file_citation", url: "https://file" },
								{ type: "url_citation" },
								{ type: "url_citation", url: "https://a.example", title: "  " },
							],
						},
					],
				},
			],
		});
		const res = await runGroundedFinancialResearch({ userId: "u", query: "q", focusArea: "taxes" });
		expect(res.citations).toEqual([{ title: "https://a.example", url: "https://a.example" }]);
		expect(res.answer).toBe("");
		const request = mockInteractionsCreate.mock.calls[0][0];
		expect(request.system_instruction).toContain("Focus area: taxes.");
		expect(request.previous_interaction_id).toBeUndefined();
	});

	it("reports in progress with no report while research is still running", async () => {
		mockInteractionsCreate.mockResolvedValue({ id: "d" });
		mockInteractionsGet.mockResolvedValue({ id: "d" });
		const started = await startDeepResearch({ userId: "u", query: "q" });
		expect(started).toMatchObject({ status: "in_progress", report: null, citations: [] });
		const polled = await getDeepResearchStatus({
			userId: "u",
			interactionId: sealInteractionId("d", "u", KEY),
		});
		expect(polled).toMatchObject({ status: "in_progress", report: null });
	});
});
