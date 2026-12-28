import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockCreateLiveCoachSessionToken = jest.fn();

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
		createLiveCoachSessionToken: (...args: unknown[]) =>
			mockCreateLiveCoachSessionToken(...args),
	};
});

import { POST } from "../route";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/live-token";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/live-token", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockCreateLiveCoachSessionToken.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 for unsupported voiceName", async () => {
		const res = await POST(makeReq({ voiceName: "NotAVoice" }));
		expect(res.status).toBe(400);
	});

	it("returns ephemeral live token config for authenticated users", async () => {
		mockCreateLiveCoachSessionToken.mockResolvedValue({
			token: "authTokens/ephemeral-abc",
			model: "gemini-4-live",
			apiVersion: "v1beta",
			expiresAt: "2026-12-14T14:00:00.000Z",
			newSessionExpiresAt: "2026-12-14T13:31:00.000Z",
			voiceName: "Kore",
			systemInstruction: "You are Fynvita's live voice financial coach.",
			inactivityTimeoutSeconds: 120,
		});

		const res = await POST(makeReq({ voiceName: "Kore", focusArea: "credit" }));
		const json = await res.json();

		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.token).toBe("authTokens/ephemeral-abc");
		expect(json.data.model).toBe("gemini-4-live");
	});

	it("returns 400 for a body that is not JSON", async () => {
		const req = makeReq();
		(req.json as jest.Mock).mockRejectedValue(new SyntaxError("bad json"));
		expect((await POST(req)).status).toBe(400);
		expect(mockCreateLiveCoachSessionToken).not.toHaveBeenCalled();
	});
});
