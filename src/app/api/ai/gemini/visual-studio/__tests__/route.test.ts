import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockGenerateFinancialVisual = jest.fn();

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
		generateFinancialVisual: (...args: unknown[]) =>
			mockGenerateFinancialVisual(...args),
	};
});

import { POST } from "../route";
import { GeminiConfigurationError } from "@/lib/ai/gemini-intelligence-service";

function makeReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/visual-studio";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/visual-studio", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockGenerateFinancialVisual.mockReset();
	});

	describe("negative-auth", () => {
		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makeReq());
			expect(res.status).toBe(401);
		});
	});

	it("returns 400 for invalid preset", async () => {
		const res = await POST(
			makeReq({ preset: "invalid_preset", prompt: "Test roadmap" }),
		);
		expect(res.status).toBe(400);
	});

	it("returns 503 when Gemini API is unconfigured", async () => {
		mockGenerateFinancialVisual.mockRejectedValue(
			new GeminiConfigurationError(),
		);
		const res = await POST(
			makeReq({ preset: "goal_poster", prompt: "Debt-free 2027 poster" }),
		);
		expect(res.status).toBe(503);
	});

	it("returns 200 with generated visual payload", async () => {
		mockGenerateFinancialVisual.mockResolvedValue({
			preset: "milestone_badge",
			model: "gemini-nano-banana-3",
			imageBase64: "cG5n",
			imageMimeType: "image/png",
			svgMarkup: null,
			caption: "Badge generated",
			aspectRatio: "1:1",
			imageSize: "2K",
			disclaimer: "Educational only.",
			generatedAt: "2026-12-14T18:00:00.000Z",
		});

		const res = await POST(
			makeReq({ preset: "milestone_badge", prompt: "Emergency fund badge" }),
		);
		const json = await res.json();
		expect(res.status).toBe(200);
		expect(json.success).toBe(true);
		expect(json.data.model).toBe("gemini-nano-banana-3");
	});

	describe("while document reading is off", () => {
		beforeEach(() => mockFlagsOff.add("tax_doc_extraction"));
		afterEach(() => mockFlagsOff.clear());

		it("refuses a file but still runs without one", async () => {
			mockGenerateFinancialVisual.mockResolvedValue({});
			expect((await POST(makeReq({ preset: "goal_poster", prompt: "House", referenceImages: [{ mimeType: "image/png", base64Data: "YQ==" }] }))).status).toBe(404);
			expect(mockGenerateFinancialVisual).not.toHaveBeenCalled();
			expect((await POST(makeReq({ preset: "goal_poster", prompt: "House" }))).status).toBe(200);
		});
	});

	it("names the limit when one image is too large", async () => {
		const image = { mimeType: "image/png", base64Data: Buffer.alloc(12 * 1024 * 1024).toString("base64") };
		const res = await POST(makeReq({ preset: "goal_poster", prompt: "House", referenceImages: [image] }));
		expect(res.status).toBe(400);
		expect((await res.json()).details).toEqual(["Each file must be 10 MB or less"]);
	});

	it("refuses images that are each allowed but too large together", async () => {
		const image = { mimeType: "image/png", base64Data: Buffer.alloc(8 * 1024 * 1024).toString("base64") };
		const res = await POST(makeReq({ preset: "goal_poster", prompt: "House", referenceImages: [image, image, image] }));
		expect(res.status).toBe(400);
		expect((await res.json()).details).toEqual(["Files must total 20 MB or less"]);
	});
});
