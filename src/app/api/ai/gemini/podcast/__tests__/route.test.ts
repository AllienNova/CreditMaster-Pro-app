import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockGenerateFinancialPodcast = jest.fn();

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
		generateFinancialPodcast: (...args: unknown[]) =>
			mockGenerateFinancialPodcast(...args),
	};
});

import { POST } from "../route";
import { GeminiConfigurationError } from "@/lib/ai/gemini-intelligence-service";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/podcast";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/podcast", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockGenerateFinancialPodcast.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 when topic is missing or too short", async () => {
		const res = await POST(makeReq({ topic: "ab" }));
		expect(res.status).toBe(400);
	});

	it("returns 503 when Gemini API is unconfigured", async () => {
		mockGenerateFinancialPodcast.mockRejectedValue(
			new GeminiConfigurationError(),
		);
		const res = await POST(makeReq({ topic: "Weekly budget checkup" }));
		expect(res.status).toBe(503);
	});

	it("returns 200 with podcast payload on success", async () => {
		mockGenerateFinancialPodcast.mockResolvedValue({
			title: "Weekly Checkup",
			summary: "Summary",
			turns: [],
			audioBase64: "UklGRg==",
			audioMimeType: "audio/wav",
			totalDurationSeconds: 20,
			bargeInContext: "ctx",
			scriptModel: "gemini-4-hydrogen",
			ttsModel: "gemini-3.8-flash-tts",
			disclaimer: "Educational only.",
			generatedAt: "2026-12-14T18:00:00.000Z",
		});

		const res = await POST(makeReq({ topic: "Weekly budget checkup" }));
		const json = await res.json();
		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.audioMimeType).toBe("audio/wav");
	});

	describe("while document reading is off", () => {
		beforeEach(() => mockFlagsOff.add("tax_doc_extraction"));
		afterEach(() => mockFlagsOff.clear());

		it("refuses a file but still runs without one", async () => {
			mockGenerateFinancialPodcast.mockResolvedValue({});
			expect((await POST(makeReq({ topic: "Budget", chartImage: { mimeType: "image/png", base64Data: "YQ==" } }))).status).toBe(404);
			expect(mockGenerateFinancialPodcast).not.toHaveBeenCalled();
			expect((await POST(makeReq({ topic: "Budget" }))).status).toBe(200);
		});
	});
});
