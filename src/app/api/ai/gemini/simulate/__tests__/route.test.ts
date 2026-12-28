import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockRunVerifiedFinancialSimulation = jest.fn();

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
		runVerifiedFinancialSimulation: (...args: unknown[]) =>
			mockRunVerifiedFinancialSimulation(...args),
	};
});

import { POST } from "../route";
import { GeminiConfigurationError } from "@/lib/ai/gemini-intelligence-service";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/simulate";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/simulate", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockRunVerifiedFinancialSimulation.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 for invalid simulation payload", async () => {
		const res = await POST(makeReq({ prompt: "hi" }));
		expect(res.status).toBe(400);
	});

	it("returns 503 when Gemini API is unconfigured", async () => {
		mockRunVerifiedFinancialSimulation.mockRejectedValue(
			new GeminiConfigurationError(),
		);
		const res = await POST(
			makeReq({
				scenarioType: "debt_payoff",
				prompt: "Compare avalanche vs snowball",
			}),
		);
		expect(res.status).toBe(503);
	});

	it("returns 200 with verified simulation output", async () => {
		mockRunVerifiedFinancialSimulation.mockResolvedValue({
			interactionId: "sim-1",
			scenarioType: "debt_payoff",
			answer: "Avalanche saves $850.",
			codeBlocks: [{ language: "python", code: "print(850)" }],
			stdoutBlocks: ["850"],
			charts: [],
			model: "gemini-4-hydrogen",
			disclaimer: "Educational only.",
			simulatedAt: "2026-12-14T18:00:00.000Z",
		});

		const res = await POST(
			makeReq({
				scenarioType: "debt_payoff",
				prompt: "Compare avalanche vs snowball",
			}),
		);
		const json = await res.json();
		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.interactionId).toBe("sim-1");
	});

	it("refuses an attachment while document reading is off, but still runs without one", async () => {
		mockFlagsOff.add("tax_doc_extraction");
		mockRunVerifiedFinancialSimulation.mockResolvedValue({ answer: "ok" });
		const attachment = { mimeType: "application/pdf", base64Data: "JVBERi0=" };
		const refused = await POST(makeReq({ prompt: "Compare my loans", attachment }));
		expect(refused.status).toBe(404);
		expect(mockRunVerifiedFinancialSimulation).not.toHaveBeenCalled();

		const ran = await POST(makeReq({ prompt: "Compare my loans" }));
		expect(ran.status).toBe(200);
		expect(mockRunVerifiedFinancialSimulation).toHaveBeenCalledWith(
			expect.objectContaining({ userId: "user-1" }),
		);
		mockFlagsOff.clear();
	});

	it("refuses a file on a follow-up, which would otherwise be ignored", async () => {
		const res = await POST(
			makeReq({
				prompt: "And with this?",
				previousInteractionId: "sim-1",
				attachment: { mimeType: "application/pdf", base64Data: "JVBERi0=" },
			}),
		);
		expect(res.status).toBe(400);
		expect(mockRunVerifiedFinancialSimulation).not.toHaveBeenCalled();
	});
});
