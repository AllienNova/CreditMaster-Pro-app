import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockAnalyzeCreditEvidence = jest.fn();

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
		analyzeCreditEvidence: (...args: unknown[]) =>
			mockAnalyzeCreditEvidence(...args),
	};
});

import { POST } from "../route";
import { GeminiConfigurationError } from "@/lib/ai/gemini-intelligence-service";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/credit-evidence";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/credit-evidence", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockAnalyzeCreditEvidence.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 on invalid sourceMode", async () => {
		const res = await POST(
			makeReq({
				sourceMode: "unknown",
				mimeType: "application/pdf",
				base64Data: "cGRm",
			}),
		);
		expect(res.status).toBe(400);
	});

	it("returns 503 when Gemini API is unconfigured", async () => {
		mockAnalyzeCreditEvidence.mockRejectedValue(
			new GeminiConfigurationError(),
		);
		const res = await POST(
			makeReq({
				sourceMode: "physical_mail_photo",
				mimeType: "image/jpeg",
				base64Data: "aW1n",
			}),
		);
		expect(res.status).toBe(503);
	});

	it("returns 200 and passes authenticated user.id to service", async () => {
		mockAnalyzeCreditEvidence.mockResolvedValue({
			interactionId: "ce-1",
			sourceMode: "physical_mail_photo",
			resolutionUsed: "high",
			extraction: {
				summary: "Postmark Nov 10",
				bureauOrCollector: "Equifax",
				postmarkDate: "2026-11-10",
				responseDeadlineDate: "2026-12-10",
				fcraClockDaysRemaining: 8,
				accountLast4: "1234",
				detectedAnomalies: [],
				statutoryAngles: [],
				recommendedNextStep: "Review",
			},
			triage: null,
			model: "gemini-4-hydrogen",
			triageModel: null,
			disclaimer: "Educational only.",
			analyzedAt: "2026-12-14T18:00:00.000Z",
		});

		const res = await POST(
			makeReq({
				sourceMode: "physical_mail_photo",
				mimeType: "image/jpeg",
				base64Data: "aW1n",
				indexIntoVault: true,
			}),
		);
		const json = await res.json();
		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(mockAnalyzeCreditEvidence).toHaveBeenCalledWith(
			expect.objectContaining({ userId: "user-1" }),
		);
	});

	it("does not keep the document in the vault while the vault is off", async () => {
		mockFlagsOff.add("gemini_evidence_vault");
		mockAnalyzeCreditEvidence.mockResolvedValue({ extraction: {} });
		const res = await POST(
			makeReq({
				sourceMode: "bureau_pdf",
				mimeType: "application/pdf",
				base64Data: "JVBERi0=",
				indexIntoVault: true,
			}),
		);
		expect(res.status).toBe(200);
		expect(mockAnalyzeCreditEvidence).toHaveBeenCalledWith(
			expect.objectContaining({ indexIntoVault: false }),
		);
		mockFlagsOff.clear();
	});
});
