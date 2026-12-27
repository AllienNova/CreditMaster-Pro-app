import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockGenerateMorningInstrumentBrief = jest.fn();

const mockFlagsOff = new Set<string>();
jest.mock("@/lib/flags", () => ({
	isFlagEnabledFailClosed: (key: string) => Promise.resolve(!mockFlagsOff.has(key)),
}));
jest.mock("@/lib/compliance/gdpr-ccpa", () => ({
	consentService: { hasConsent: () => Promise.resolve(true) },
}));
jest.mock("@/lib/security/redis-rate-limiting", () => ({
	RedisRateLimiter: class {
		check = () => Promise.resolve({ allowed: true, remaining: 1, resetAt: new Date() });
	},
}));
jest.mock("@/lib/auth/jwt-validation", () => ({
	jwtValidation: {
		validateFromHeaders: (...args: unknown[]) =>
			mockValidateFromHeaders(...args),
	},
}));
jest.mock("@/lib/auth/resolve-role", () => ({
	resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/ai/gemini-multimodal-service", () => {
	const actual = jest.requireActual("@/lib/ai/gemini-multimodal-service");
	return {
		...actual,
		generateMorningInstrumentBrief: (...args: unknown[]) =>
			mockGenerateMorningInstrumentBrief(...args),
	};
});

import { POST } from "../route";
import { GeminiConfigurationError } from "@/lib/ai/gemini-intelligence-service";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/morning-brief";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/morning-brief", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockGenerateMorningInstrumentBrief.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 when tickers array is empty", async () => {
		const res = await POST(makeReq({ tickers: [] }));
		expect(res.status).toBe(400);
	});

	it("returns 503 when Gemini API is unconfigured", async () => {
		mockGenerateMorningInstrumentBrief.mockRejectedValue(
			new GeminiConfigurationError(),
		);
		const res = await POST(makeReq({ tickers: ["SPY"] }));
		expect(res.status).toBe(503);
	});

	it("returns 200 with morning brief data", async () => {
		mockGenerateMorningInstrumentBrief.mockResolvedValue({
			interactionId: "mb-1",
			tickers: ["SPY"],
			model: "gemini-4-hydrogen",
			summary: "Probabilistic scenarios.",
			catalysts: "CPI release",
			citations: [],
			codeBlocks: [],
			stdoutBlocks: [],
			charts: [],
			triage: null,
			disclaimer: "Educational only.",
			generatedAt: "2026-12-14T18:00:00.000Z",
		});

		const res = await POST(makeReq({ tickers: ["SPY"] }));
		const json = await res.json();
		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.tickers).toEqual(["SPY"]);
	});
});
