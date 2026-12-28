import { NextRequest } from "next/server";
import { InteractionOwnershipError } from "@/lib/ai/interaction-handle";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockGetDeepResearchStatus = jest.fn();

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
		getDeepResearchStatus: (...args: unknown[]) =>
			mockGetDeepResearchStatus(...args),
	};
});

import { GET } from "../route";

function makeReq(id = "deep-1"): NextRequest {
	const url = `http://localhost:3000/api/ai/gemini/research/${id}`;
	return {
		url,
		method: "GET",
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/research/[id]", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockGetDeepResearchStatus.mockReset();
	});

	describe("negative-auth", () => {
		it("GET returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await GET(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 404 when user does not own the research task", async () => {
		mockGetDeepResearchStatus.mockRejectedValue(new InteractionOwnershipError());
		const res = await GET(makeReq("deep-other"));
		expect(res.status).toBe(404);
	});

	it("returns completed deep research report for owner", async () => {
		mockGetDeepResearchStatus.mockResolvedValue({
			mode: "deep",
			interactionId: "deep-1",
			status: "completed",
			report: "Detailed research report.",
			citations: [],
			updatedAt: "2026-12-14T13:31:00.000Z",
		});

		const res = await GET(makeReq("deep-1"));
		const json = await res.json();

		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.status).toBe("completed");
	});

	it.each([
		["a missing id", ""],
		["an over-long id", "x".repeat(401)],
	])("returns 400 for %s without contacting the provider", async (_label, id) => {
		const res = await GET(makeReq(id));
		expect(res.status).toBe(400);
		expect(mockGetDeepResearchStatus).not.toHaveBeenCalled();
	});

	it("looks up the decoded id for the signed-in user only", async () => {
		mockGetDeepResearchStatus.mockResolvedValue({ status: "in_progress" });
		await GET(makeReq("abc%2Edef"));
		expect(mockGetDeepResearchStatus).toHaveBeenCalledWith({ userId: "user-1", interactionId: "abc.def" });
	});

	it("does not leak the provider's error text", async () => {
		mockGetDeepResearchStatus.mockRejectedValue(new Error("SECRET-UPSTREAM-DETAIL"));
		const res = await GET(makeReq("deep-1"));
		expect(res.status).toBeGreaterThanOrEqual(500);
		expect(JSON.stringify(await res.json())).not.toContain("SECRET-UPSTREAM-DETAIL");
	});
});
