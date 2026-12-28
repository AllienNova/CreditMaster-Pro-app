import { GoogleProvider, createGoogleProvider } from "../google-provider";
import { ProviderError } from "../types";

const mockInteractionsCreate = jest.fn();
const mockClientOptions = jest.fn();

jest.mock("@google/genai", () => ({
	GoogleGenAI: function MockGoogleGenAI(options: unknown) {
		mockClientOptions(options);
		return {
			interactions: {
				create: (...args: unknown[]) => mockInteractionsCreate(...args),
			},
		};
	},
}));

const userMessage = [{ role: "user" as const, content: "Hi" }];

describe("GoogleProvider edge behaviour", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = { ...originalEnv, GEMINI_API_KEY: "key-one" };
		delete process.env.GOOGLE_API_KEY;
		mockInteractionsCreate.mockResolvedValue({ output_text: "ok" });
	});

	afterAll(() => {
		process.env = originalEnv;
	});

	it("fails without calling Google when no key is configured", async () => {
		delete process.env.GEMINI_API_KEY;
		await expect(new GoogleProvider().chat("gemini-4-neon", userMessage)).rejects.toMatchObject({
			name: "ProviderError",
			retryable: false,
		});
		expect(mockClientOptions).not.toHaveBeenCalled();
		expect(mockInteractionsCreate).not.toHaveBeenCalled();
	});

	it("reuses the client until the API key is rotated", async () => {
		const provider = createGoogleProvider();
		await provider.chat("gemini-4-neon", userMessage);
		await provider.chat("gemini-4-neon", userMessage);
		expect(mockClientOptions).toHaveBeenCalledTimes(1);

		process.env.GEMINI_API_KEY = "key-two";
		await provider.chat("gemini-4-neon", userMessage);
		expect(mockClientOptions.mock.calls).toEqual([[{ apiKey: "key-one" }], [{ apiKey: "key-two" }]]);
	});

	it("sends assistant turns as model output and joins system messages", async () => {
		await new GoogleProvider().chat("gemini-4-neon", [
			{ role: "system", content: "Rule A" },
			{ role: "system", content: "Rule B" },
			{ role: "user", content: "Question" },
			{ role: "assistant", content: "Answer" },
		]);
		expect(mockInteractionsCreate.mock.calls[0][0]).toMatchObject({
			system_instruction: "Rule A\nRule B",
			store: false,
			generation_config: { temperature: 0.7, max_output_tokens: 2000 },
			input: [
				{ type: "user_input", content: [{ type: "text", text: "Question" }] },
				{ type: "model_output", content: [{ type: "text", text: "Answer" }] },
			],
		});
	});

	it("sends one empty user turn when there is only a system message", async () => {
		await new GoogleProvider().chat("gemini-4-neon", [{ role: "system", content: "Only rules" }]);
		expect(mockInteractionsCreate.mock.calls[0][0].input).toEqual([
			{ type: "user_input", content: [{ type: "text", text: "" }] },
		]);
	});

	it("assembles text from model output steps only, and defaults usage and id", async () => {
		mockInteractionsCreate.mockResolvedValue({
			steps: [
				{ type: "thought", content: [{ type: "text", text: "private reasoning" }] },
				{ type: "model_output", content: [{ type: "text", text: "Part one. " }, { type: "image" }] },
				{ type: "model_output", content: [{ type: "text", text: "Part two." }] },
				{ type: "model_output" },
			],
		});
		const res = await new GoogleProvider().chat("gemini-4-neon", userMessage);
		expect(res.choices[0].message.content).toBe("Part one. Part two.");
		expect(res.id).toMatch(/^google-\d+$/);
		expect(res.usage).toEqual({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 });
	});

	it("sums input and output tokens when Google reports no total", async () => {
		mockInteractionsCreate.mockResolvedValue({
			id: "i-1",
			output_text: "ok",
			usage: { total_input_tokens: 7, total_output_tokens: 5 },
		});
		const res = await new GoogleProvider().chat("gemini-4-neon", userMessage);
		expect(res.usage?.total_tokens).toBe(12);
	});

	it.each([
		["a 503", Object.assign(new Error("unavailable"), { status: 503 }), true, 503],
		["a timeout", new Error("Request Timeout"), true, undefined],
		["a 400", Object.assign(new Error("bad request"), { status: 400 }), false, 400],
		["a non-Error throw", "boom", false, undefined],
	])("classifies %s from a stream start", async (_label, thrown, retryable, statusCode) => {
		mockInteractionsCreate.mockRejectedValue(thrown);
		const failure = await new GoogleProvider()
			.chatStream("gemini-4-neon", userMessage)
			.catch((e: unknown) => e);
		expect(failure).toBeInstanceOf(ProviderError);
		expect(failure).toMatchObject({ retryable, statusCode, cause: thrown });
	});
});
