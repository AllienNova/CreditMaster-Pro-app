/**
 * TradingAgent LLM call when AIML_API_KEY is absent but a direct provider key is set.
 */
import { z } from "zod";
import { TradingAgent } from "../base-agent";
import type { BaseAgentDecision } from "../agent-types";

const mockComplete = jest.fn();

jest.mock("@/lib/model-router", () => ({
  TaskType: { REASONING: "reasoning" },
  getModelRouter: () => ({
    complete: (...args: unknown[]) => mockComplete(...args),
  }),
}));

class ProbeAgent extends TradingAgent<BaseAgentDecision> {
  protected buildPrompt(): string {
    return "prompt";
  }
  protected parseResponse(): BaseAgentDecision {
    throw new Error("unused");
  }
  call(): ReturnType<ProbeAgent["callLLM"]> {
    return this.callLLM("Analyze AAPL", false);
  }
}

const agent = new ProbeAgent({
  agentType: "sentiment",
  name: "Probe",
  description: "probe",
  defaultModel: "default-model",
  defaultProvider: "aiml",
  maxLatencyMs: 1000,
  maxRetries: 0,
  requiredForConsensus: false,
  consensusWeight: 0,
  responseSchema: z.any(),
});

const PROVIDER_KEYS = [
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "DEEPSEEK_API_KEY",
  "MISTRAL_API_KEY",
];

describe("TradingAgent direct-provider fallback", () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.AIML_API_KEY;
    PROVIDER_KEYS.forEach((key) => delete process.env[key]);
    global.fetch = jest.fn();
  });

  afterAll(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it("calls no model when no provider is configured", async () => {
    await expect(agent.call()).rejects.toThrow("AIML_API_KEY not configured");
    expect(mockComplete).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each(PROVIDER_KEYS)("routes through the model router when only %s is set", async (key) => {
    process.env[key] = "test-key";
    mockComplete.mockResolvedValue({
      model: "routed-model",
      choices: [{ message: { content: '{"ok":true}' } }],
      usage: { total_tokens: 500 },
    });

    const result = await agent.call();

    expect(result).toMatchObject({ text: '{"ok":true}', model: "routed-model", tokenCount: 500 });
    expect(result.costUsd).toBeCloseTo(0.001);
    expect(mockComplete).toHaveBeenCalledWith(
      "reasoning",
      [
        { role: "system", content: expect.stringContaining("valid JSON") },
        { role: "user", content: "Analyze AAPL" },
      ],
      { temperature: 0.3, max_tokens: 2000 },
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("returns empty text and the default model when the router reports neither", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    mockComplete.mockResolvedValue({ choices: [] });
    await expect(agent.call()).resolves.toMatchObject({
      text: "",
      model: "default-model",
      tokenCount: 0,
      costUsd: 0,
    });
  });

  it.each([new Error("no healthy provider"), "boom"])(
    "fails without passing on the provider's own error (%s)",
    async (thrown) => {
      process.env.GEMINI_API_KEY = "test-key";
      mockComplete.mockRejectedValue(thrown);
      await expect(agent.call()).rejects.toThrow(/^The analysis model is unavailable$/);
    },
  );
});
