import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockIndexVaultArtifact = jest.fn();
const mockSearchVaultArtifacts = jest.fn();
const mockListVaultArtifacts = jest.fn();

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
		indexVaultArtifact: (...args: unknown[]) =>
			mockIndexVaultArtifact(...args),
		searchVaultArtifacts: (...args: unknown[]) =>
			mockSearchVaultArtifacts(...args),
		listVaultArtifacts: (...args: unknown[]) =>
			mockListVaultArtifacts(...args),
	};
});

import { GET, POST } from "../route";
import { GeminiConfigurationError } from "@/lib/ai/gemini-intelligence-service";

function makeGetReq(query = ""): NextRequest {
	const url = `http://localhost:3000/api/ai/gemini/vault${query ? `?q=${encodeURIComponent(query)}` : ""}`;
	return {
		url,
		method: "GET",
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

function makePostReq(body: Record<string, unknown> = {}): NextRequest {
	const url = "http://localhost:3000/api/ai/gemini/vault";
	return {
		url,
		method: "POST",
		json: jest.fn().mockResolvedValue(body),
		headers: new Headers(),
		nextUrl: new URL(url),
	} as unknown as NextRequest;
}

describe("/api/ai/gemini/vault", () => {
	beforeEach(() => {
		mockValidateFromHeaders.mockResolvedValue({
			valid: true,
			user: { id: "user-1", email: "user@example.com" },
		});
		mockResolveRoleFromDb.mockResolvedValue("user");
		mockIndexVaultArtifact.mockReset();
		mockSearchVaultArtifacts.mockReset();
		mockListVaultArtifacts.mockReset();
	});

	describe("negative-auth", () => {
		it("GET returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await GET(makeGetReq());
			expect(res.status).toBe(401);
		});

		it("POST returns 401 when unauthenticated", async () => {
			mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
			const res = await POST(makePostReq());
			expect(res.status).toBe(401);
		});
	});

	it("GET lists user artifacts when no query is given", async () => {
		mockListVaultArtifacts.mockReturnValue([
			{
				id: "v1",
				title: "USPS Receipt",
				modality: "image",
				summary: "Certified mail green card",
				tags: ["usps"],
				createdAt: "2026-12-14T18:00:00.000Z",
			},
		]);
		const res = await GET(makeGetReq());
		const json = await res.json();
		expect(res.status).toBe(200);
		expect(json.data.mode).toBe("list");
		expect(mockListVaultArtifacts).toHaveBeenCalledWith("user-1");
	});

	it("GET searches user artifacts with gemini-embedding-2 when q is set", async () => {
		mockSearchVaultArtifacts.mockResolvedValue([
			{
				id: "v1",
				title: "USPS Receipt",
				modality: "image",
				summary: "Certified mail green card",
				tags: ["usps"],
				createdAt: "2026-12-14T18:00:00.000Z",
				similarity: 0.94,
			},
		]);
		const res = await GET(makeGetReq("certified mail"));
		const json = await res.json();
		expect(res.status).toBe(200);
		expect(json.data.mode).toBe("search");
		expect(mockSearchVaultArtifacts).toHaveBeenCalledWith({
			userId: "user-1",
			query: "certified mail",
			topK: 5,
		});
	});

	it("POST returns 503 when Gemini API is unconfigured and 200 on valid artifact", async () => {
		mockIndexVaultArtifact.mockRejectedValueOnce(
			new GeminiConfigurationError(),
		);
		const res503 = await POST(
			makePostReq({
				title: "Mail receipt",
				modality: "text",
				summary: "Sent dispute via certified mail",
			}),
		);
		expect(res503.status).toBe(503);

		mockIndexVaultArtifact.mockResolvedValueOnce({
			id: "v2",
			title: "Mail receipt",
			modality: "text",
			summary: "Sent dispute via certified mail",
			tags: [],
			createdAt: "2026-12-14T18:00:00.000Z",
		});
		const res200 = await POST(
			makePostReq({
				title: "Mail receipt",
				modality: "text",
				summary: "Sent dispute via certified mail",
			}),
		);
		const json = await res200.json();
		expect(res200.status).toBe(200);
		expect(json.data.id).toBe("v2");
	});

	it("refuses to store a file while document reading is off", async () => {
		mockFlagsOff.add("tax_doc_extraction");
		mockIndexVaultArtifact.mockReset();
		const res = await POST(
			makePostReq({
				title: "Letter",
				modality: "document",
				summary: "A letter from a collector",
				mimeType: "application/pdf",
				base64Data: "JVBERi0=",
			}),
		);
		expect(res.status).toBe(404);
		expect(mockIndexVaultArtifact).not.toHaveBeenCalled();
		mockFlagsOff.clear();
	});
});
