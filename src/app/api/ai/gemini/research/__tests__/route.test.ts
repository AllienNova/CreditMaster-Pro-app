import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockRunGroundedFinancialResearch = jest.fn();
const mockStartDeepResearch = jest.fn();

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
		runGroundedFinancialResearch: (...args: unknown[]) =>
			mockRunGroundedFinancialResearch(...args),
		startDeepResearch: (...args: unknown[]) => mockStartDeepResearch(...args),
	};
});

import { POST } from "../route";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/research";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/research", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockRunGroundedFinancialResearch.mockReset();
		mockStartDeepResearch.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 when query is too short", async () => {
		const res = await POST(makeReq({ query: "hi" }));
		expect(res.status).toBe(400);
	});

	it("runs grounded search research by default", async () => {
		mockRunGroundedFinancialResearch.mockResolvedValue({
			mode: "grounded",
			interactionId: "int-1",
			answer: "Federal student loan SAVE updates...",
			citations: [{ title: "studentaid.gov", url: "https://studentaid.gov" }],
			model: "gemini-4-hydrogen",
			disclaimer: "Educational only.",
		});

		const res = await POST(
			makeReq({ query: "What are current PSLF rules?" }),
		);
		const json = await res.json();

		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.citations).toHaveLength(1);
	});

	it("starts background deep research when mode=deep", async () => {
		mockStartDeepResearch.mockResolvedValue({
			mode: "deep",
			interactionId: "deep-1",
			status: "in_progress",
			report: null,
			citations: [],
			updatedAt: "2026-12-14T13:30:00.000Z",
		});

		const res = await POST(
			makeReq({ query: "Compare 2026 IRA limits and Roth backdoor rules", mode: "deep" }),
		);
		const json = await res.json();

		expect(res.status).toBe(200);
		expect(json.data.interactionId).toBe("deep-1");
		expect(mockStartDeepResearch).toHaveBeenCalledWith({
			userId: "user-1",
			query: "Compare 2026 IRA limits and Roth backdoor rules",
		});
	});
});
