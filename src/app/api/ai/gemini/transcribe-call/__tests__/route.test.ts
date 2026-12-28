import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockAnalyzeCallOrPortalRecording = jest.fn();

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
		analyzeCallOrPortalRecording: (...args: unknown[]) =>
			mockAnalyzeCallOrPortalRecording(...args),
	};
});

import { POST } from "../route";
import { GeminiConfigurationError } from "@/lib/ai/gemini-intelligence-service";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/transcribe-call";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/transcribe-call", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockAnalyzeCallOrPortalRecording.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 on unsupported mimeType", async () => {
		const res = await POST(
			makeReq({
				mediaKind: "audio",
				mimeType: "text/plain",
				base64Data: "abc",
			}),
		);
		expect(res.status).toBe(400);
	});

	it("returns 503 when Gemini API is unconfigured", async () => {
		mockAnalyzeCallOrPortalRecording.mockRejectedValue(
			new GeminiConfigurationError(),
		);
		const res = await POST(
			makeReq({
				mediaKind: "audio",
				mimeType: "audio/mp3",
				base64Data: "bXAz",
			}),
		);
		expect(res.status).toBe(503);
	});

	it("returns 200 with diarized extraction and triage", async () => {
		mockAnalyzeCallOrPortalRecording.mockResolvedValue({
			mediaKind: "audio",
			transcript: "Speaker 1: Hello",
			extraction: {
				summary: "Call summary",
				speakers: ["Speaker 1"],
				promisedTerms: [],
				referenceNumbers: [],
				keyDates: [],
				followUpActions: [],
			},
			triage: null,
			transcriptionModel: "gemini-3.5-transcribe",
			analysisModel: "gemini-4-hydrogen",
			triageModel: null,
			disclaimer: "Educational only.",
			analyzedAt: "2026-12-14T18:00:00.000Z",
		});

		const res = await POST(
			makeReq({
				mediaKind: "audio",
				mimeType: "audio/mp3",
				base64Data: "bXAz",
			}),
		);
		const json = await res.json();
		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.transcriptionModel).toBe("gemini-3.5-transcribe");
	});

	it("refuses a video labelled as audio", async () => {
		const res = await POST(makeReq({ mediaKind: "audio", mimeType: "video/mp4", base64Data: "bXAz" }));
		expect(res.status).toBe(400);
		expect(mockAnalyzeCallOrPortalRecording).not.toHaveBeenCalled();
	});

	it("is off while document reading is off", async () => {
		mockFlagsOff.add("tax_doc_extraction");
		const res = await POST(makeReq({ mediaKind: "audio", mimeType: "audio/mp3", base64Data: "bXAz" }));
		mockFlagsOff.clear();
		expect(res.status).toBe(404);
		expect(mockAnalyzeCallOrPortalRecording).not.toHaveBeenCalled();
	});
});
