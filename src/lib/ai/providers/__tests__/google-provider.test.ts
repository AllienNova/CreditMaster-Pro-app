import {
	GoogleProvider,
	normalizeGeminiModelId,
} from "../google-provider";
import { ProviderError } from "../types";

const mockInteractionsCreate = jest.fn();

jest.mock("@google/genai", () => ({
	GoogleGenAI: function MockGoogleGenAI() {
		return {
			interactions: {
				create: (...args: unknown[]) => mockInteractionsCreate(...args),
			},
		};
	},
}));

describe("GoogleProvider (Gemini 4 Interactions API)", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = { ...originalEnv };
		mockInteractionsCreate.mockReset();
	});

	afterAll(() => {
		process.env = originalEnv;
	});

	it("reports availability when GEMINI_API_KEY or GOOGLE_API_KEY is set", () => {
		delete process.env.GEMINI_API_KEY;
		delete process.env.GOOGLE_API_KEY;
		const provider = new GoogleProvider();
		expect(provider.isAvailable()).toBe(false);

		process.env.GEMINI_API_KEY = "test-gemini-key";
		expect(provider.isAvailable()).toBe(true);

		delete process.env.GEMINI_API_KEY;
		process.env.GOOGLE_API_KEY = "test-google-key";
		expect(provider.isAvailable()).toBe(true);
	});

	it("substitutes legacy Gemini models with gemini-4-hydrogen", () => {
		expect(normalizeGeminiModelId("google/gemini-2.5-pro")).toBe(
			"gemini-4-hydrogen",
		);
		expect(normalizeGeminiModelId("gemini-2.5-flash")).toBe("gemini-4-hydrogen");
		expect(normalizeGeminiModelId("gemini-2.0-flash")).toBe("gemini-4-hydrogen");
		expect(normalizeGeminiModelId("gemini-1.5-pro")).toBe("gemini-4-hydrogen");
		expect(normalizeGeminiModelId("google/gemini-4-carbon")).toBe(
			"gemini-4-carbon",
		);
	});

	it("calls client.interactions.create and normalizes usage & output_text", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";
		mockInteractionsCreate.mockResolvedValue({
			id: "inter-123",
			output_text: "Pay down your card below 10% utilization.",
			usage: {
				total_input_tokens: 24,
				total_output_tokens: 12,
				total_tokens: 36,
			},
		});

		const provider = new GoogleProvider();
		const res = await provider.chat(
			"google/gemini-4-hydrogen",
			[
				{ role: "system", content: "Be concise." },
				{ role: "user", content: "How do I lower utilization?" },
			],
			{ temperature: 0.4, max_tokens: 500 },
		);

		expect(mockInteractionsCreate).toHaveBeenCalledWith(
			expect.objectContaining({
				model: "gemini-4-hydrogen",
				system_instruction: "Be concise.",
				store: false,
				generation_config: expect.objectContaining({
					temperature: 0.4,
					max_output_tokens: 500,
				}),
			}),
		);
		expect(res.choices[0].message.content).toBe(
			"Pay down your card below 10% utilization.",
		);
		expect(res.usage).toEqual({
			prompt_tokens: 24,
			completion_tokens: 12,
			total_tokens: 36,
		});
	});

	it("streams step.delta text chunks via Interactions API", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";
		async function* mockStream() {
			yield { event_type: "interaction.created" };
			yield {
				event_type: "step.delta",
				delta: { type: "text", text: "Hello " },
			};
			yield {
				event_type: "step.delta",
				delta: { type: "text", text: "world" },
			};
			yield { event_type: "interaction.completed" };
		}
		mockInteractionsCreate.mockResolvedValue(mockStream());

		const provider = new GoogleProvider();
		const stream = await provider.chatStream("google/gemini-4-neon", [
			{ role: "user", content: "Hi" },
		]);

		const chunks: string[] = [];
		for await (const chunk of stream) {
			if (chunk.choices[0]?.delta?.content) {
				chunks.push(chunk.choices[0].delta.content);
			}
		}

		expect(mockInteractionsCreate).toHaveBeenCalledWith(
			expect.objectContaining({
				model: "gemini-4-neon",
				stream: true,
				store: false,
			}),
		);
		expect(chunks.join("")).toBe("Hello world");
	});

	it("wraps 429 rate-limit errors as retryable ProviderError", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";
		const apiErr = Object.assign(new Error("Quota exceeded"), { status: 429 });
		mockInteractionsCreate.mockRejectedValue(apiErr);

		const provider = new GoogleProvider();
		await expect(
			provider.chat("google/gemini-4-hydrogen", [
				{ role: "user", content: "Hi" },
			]),
		).rejects.toMatchObject({
			name: "ProviderError",
			provider: "Google",
			retryable: true,
			statusCode: 429,
		} satisfies Partial<ProviderError>);
	});
});
