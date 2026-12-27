/**
 * Google Gemini Direct Provider
 *
 * Native integration with Google GenAI using the official `@google/genai` SDK
 * (v3.9+ Interactions API, Gemini 4 model family).
 */

import { GoogleGenAI } from "@google/genai";
import type { ChatMessage, ChatOptions } from "@/lib/aiml-service";
import {
	type AIProvider,
	type NormalizedChatCompletion,
	type NormalizedChatCompletionChunk,
	ProviderError,
} from "./types";

const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

const LEGACY_GEMINI_PATTERN =
	/^(?:models\/)?(?:gemini-(?:2\.5|2\.0|1\.5|1\.0)|gemini-live-2\.5|gemini-4-argon)/i;

/**
 * Normalize a model identifier for the Google Gemini Interactions API:
 * - Strips any leading `google/` router prefix
 * - Substitutes legacy/deprecated Gemini models (`2.5`/`2.0`/`1.5`/`4-argon`)
 *   with `gemini-4-hydrogen`
 */
export function normalizeGeminiModelId(modelId?: string): string {
	const raw = (
		modelId ||
		process.env.GOOGLE_DEFAULT_MODEL ||
		DEFAULT_GEMINI_MODEL
	)
		.trim()
		.replace(/^google\//i, "");

	if (!raw || LEGACY_GEMINI_PATTERN.test(raw)) {
		return DEFAULT_GEMINI_MODEL;
	}
	return raw;
}

export class GoogleProvider implements AIProvider {
	readonly name = "Google";
	private client: GoogleGenAI | null = null;
	private clientKey: string | null = null;

	private resolveApiKey(): string | undefined {
		const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
		return key && key.trim().length > 0 ? key.trim() : undefined;
	}

	isAvailable(): boolean {
		return Boolean(this.resolveApiKey());
	}

	private getClient(): GoogleGenAI {
		const apiKey = this.resolveApiKey();
		if (!apiKey) {
			throw new Error("GEMINI_API_KEY or GOOGLE_API_KEY is required");
		}
		if (!this.client || this.clientKey !== apiKey) {
			this.client = new GoogleGenAI({ apiKey });
			this.clientKey = apiKey;
		}
		return this.client;
	}

	async chat(
		modelId: string,
		messages: ChatMessage[],
		options?: ChatOptions,
	): Promise<NormalizedChatCompletion> {
		try {
			const { system, input } = this.toInteractionFormat(messages);
			const model = normalizeGeminiModelId(modelId);

			const interaction = await this.getClient().interactions.create({
				model,
				input,
				system_instruction: system || undefined,
				generation_config: {
					temperature: options?.temperature ?? 0.7,
					max_output_tokens: options?.max_tokens ?? 2000,
					top_p: options?.top_p,
				},
				store: false,
			});

			return this.normalizeInteractionCompletion(interaction, model);
		} catch (err) {
			throw this.toProviderError(err, modelId, "chat");
		}
	}

	async chatStream(
		modelId: string,
		messages: ChatMessage[],
		options?: ChatOptions,
	): Promise<AsyncIterable<NormalizedChatCompletionChunk>> {
		try {
			const { system, input } = this.toInteractionFormat(messages);
			const model = normalizeGeminiModelId(modelId);

			const stream = await this.getClient().interactions.create({
				model,
				input,
				system_instruction: system || undefined,
				generation_config: {
					temperature: options?.temperature ?? 0.7,
					max_output_tokens: options?.max_tokens ?? 2000,
					top_p: options?.top_p,
				},
				store: false,
				stream: true,
			});

			return this.normalizeInteractionStream(stream, model);
		} catch (err) {
			throw this.toProviderError(err, modelId, "chatStream");
		}
	}

	private toInteractionFormat(messages: ChatMessage[]): {
		system: string | null;
		input: Array<
			| { type: "user_input"; content: Array<{ type: "text"; text: string }> }
			| { type: "model_output"; content: Array<{ type: "text"; text: string }> }
		>;
	} {
		const systemMsgs = messages.filter((m) => m.role === "system");
		const system =
			systemMsgs.length > 0
				? systemMsgs.map((m) => m.content).join("\n")
				: null;

		const turns = messages
			.filter((m) => m.role !== "system")
			.map((m) =>
				m.role === "assistant"
					? {
							type: "model_output" as const,
							content: [{ type: "text" as const, text: m.content }],
						}
					: {
							type: "user_input" as const,
							content: [{ type: "text" as const, text: m.content }],
						},
			);

		const input =
			turns.length > 0
				? turns
				: [
						{
							type: "user_input" as const,
							content: [{ type: "text" as const, text: "" }],
						},
					];

		return { system, input };
	}

	private normalizeInteractionCompletion(
		interaction: {
			id?: string;
			output_text?: string;
			steps?: Array<{
				type?: string;
				content?: Array<{ type?: string; text?: string }>;
			}>;
			usage?: {
				total_input_tokens?: number;
				total_output_tokens?: number;
				total_tokens?: number;
			};
		},
		modelId: string,
	): NormalizedChatCompletion {
		let text = interaction.output_text ?? "";
		if (!text && Array.isArray(interaction.steps)) {
			const parts: string[] = [];
			for (const step of interaction.steps) {
				if (step.type === "model_output" && Array.isArray(step.content)) {
					for (const item of step.content) {
						if (item.type === "text" && item.text) {
							parts.push(item.text);
						}
					}
				}
			}
			text = parts.join("");
		}

		const promptTokens = interaction.usage?.total_input_tokens ?? 0;
		const completionTokens = interaction.usage?.total_output_tokens ?? 0;
		const totalTokens =
			interaction.usage?.total_tokens ?? promptTokens + completionTokens;

		return {
			id: interaction.id || `google-${Date.now()}`,
			object: "chat.completion",
			created: Math.floor(Date.now() / 1000),
			model: modelId,
			choices: [
				{
					index: 0,
					message: { role: "assistant", content: text },
					finish_reason: "stop",
				},
			],
			usage: {
				prompt_tokens: promptTokens,
				completion_tokens: completionTokens,
				total_tokens: totalTokens,
			},
		};
	}

	private async *normalizeInteractionStream(
		source: AsyncIterable<unknown>,
		modelId: string,
	): AsyncIterable<NormalizedChatCompletionChunk> {
		for await (const rawEvent of source) {
			const event = rawEvent as {
				event_type?: string;
				delta?: { type?: string; text?: string };
			};
			if (
				event.event_type === "step.delta" &&
				event.delta?.type === "text" &&
				event.delta.text
			) {
				yield {
					id: `google-${Date.now()}`,
					object: "chat.completion.chunk",
					created: Math.floor(Date.now() / 1000),
					model: modelId,
					choices: [
						{
							index: 0,
							delta: { role: "assistant", content: event.delta.text },
							finish_reason: null,
						},
					],
				};
			}
		}
	}

	private toProviderError(
		err: unknown,
		modelId: string,
		operation: string,
	): ProviderError {
		const message = err instanceof Error ? err.message : "Unknown error";
		const status =
			err && typeof err === "object" && "status" in err
				? Number((err as Record<string, unknown>).status)
				: undefined;

		const retryable =
			status === 429 ||
			(status !== undefined && status >= 500) ||
			message.toLowerCase().includes("timeout");

		return new ProviderError(
			`Google ${operation} failed: ${message}`,
			this.name,
			modelId,
			retryable,
			status,
			err,
		);
	}
}

export function createGoogleProvider(): GoogleProvider {
	return new GoogleProvider();
}
