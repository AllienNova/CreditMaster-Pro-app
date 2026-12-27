import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockAnalyzeFinancialDocument = jest.fn();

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
jest.mock("@/lib/ai/gemini-intelligence-service", () => {
	const actual = jest.requireActual("@/lib/ai/gemini-intelligence-service");
	return {
		...actual,
		analyzeFinancialDocument: (...args: unknown[]) =>
			mockAnalyzeFinancialDocument(...args),
	};
});

import { POST } from "../route";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/analyze-document";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/analyze-document", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockAnalyzeFinancialDocument.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 for invalid mimeType", async () => {
		const res = await POST(
			makeReq({ mimeType: "application/x-msdownload", base64Data: "abc" }),
		);
		expect(res.status).toBe(400);
	});

	it("returns structured extraction + triage payload", async () => {
		mockAnalyzeFinancialDocument.mockResolvedValue({
			extraction: {
				summary: "Hospital invoice",
				issuerOrMerchant: "Metro Health",
				documentDate: null,
				dueDate: null,
				totalAmount: "$210.00",
				aprPercent: null,
				accountLast4: null,
				lineItems: [],
				potentialIssues: [],
				recommendedNextStep: "Verify insurance EOB.",
				educationalDisclaimer: "Educational only.",
			},
			triage: null,
			routedActions: [],
			model: "gemini-4-hydrogen",
			triageModel: null,
			analyzedAt: "2026-12-14T13:30:00.000Z",
		});

		const res = await POST(
			makeReq({
				mimeType: "application/pdf",
				base64Data: Buffer.from("pdf").toString("base64"),
				fileName: "bill.pdf",
			}),
		);
		const json = await res.json();

		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.extraction.summary).toBe("Hospital invoice");
	});
});
