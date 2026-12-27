import { NextRequest, NextResponse } from "next/server";

const flagsOn = new Set<string>();
const mockHasConsent = jest.fn();
const mockCheck = jest.fn();
const mockValidate = jest.fn();

jest.mock("@/lib/flags", () => ({
  isFlagEnabledFailClosed: (key: string) => Promise.resolve(mockIsOn(key)),
}));
const mockIsOn = (key: string) => flagsOn.has(key);
jest.mock("@/lib/compliance/gdpr-ccpa", () => ({
  consentService: { hasConsent: (...args: unknown[]) => mockHasConsent(...args) },
}));
jest.mock("@/lib/security/redis-rate-limiting", () => ({
  RedisRateLimiter: class {
    constructor(
      _config: unknown,
      private name: string,
    ) {}
    check = (userId: string) => mockCheck(this.name, userId);
  },
}));
jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: { validateFromHeaders: (...args: unknown[]) => mockValidate(...args) },
}));
jest.mock("@/lib/auth/resolve-role", () => ({ resolveRoleFromDb: () => Promise.resolve("user") }));

import { withAuth } from "@/lib/auth/api-guard";
import { withGemini } from "../gemini-access";
import { GeminiConfigurationError } from "../gemini-intelligence-service";
import { InteractionOwnershipError } from "../interaction-handle";
import { GET as status } from "@/app/api/ai/gemini/status/route";
import * as analyzeDocument from "@/app/api/ai/gemini/analyze-document/route";
import * as creditEvidence from "@/app/api/ai/gemini/credit-evidence/route";
import * as liveToken from "@/app/api/ai/gemini/live-token/route";
import * as morningBrief from "@/app/api/ai/gemini/morning-brief/route";
import * as podcast from "@/app/api/ai/gemini/podcast/route";
import * as research from "@/app/api/ai/gemini/research/route";
import * as researchStatus from "@/app/api/ai/gemini/research/[id]/route";
import * as simulate from "@/app/api/ai/gemini/simulate/route";
import * as transcribeCall from "@/app/api/ai/gemini/transcribe-call/route";
import * as vault from "@/app/api/ai/gemini/vault/route";
import * as visualStudio from "@/app/api/ai/gemini/visual-studio/route";

const url = "http://localhost:3000/api/ai/gemini/x";
const request = {
  url,
  method: "POST",
  json: () => Promise.resolve({}),
  headers: new Headers(),
  nextUrl: new URL(url),
} as unknown as NextRequest;

const allow = { allowed: true, remaining: 1, resetAt: new Date(), retryAfter: undefined };
const deny = { allowed: false, remaining: 0, resetAt: new Date(), retryAfter: 30 };
const handler = jest.fn();
const route = (options = {}) => 
  withAuth(withGemini({ failureMessage: "It failed.", ...options }, handler));

beforeEach(() => {
  flagsOn.clear();
  flagsOn.add("gemini_tools");
  mockHasConsent.mockResolvedValue(true);
  mockCheck.mockResolvedValue(allow);
  mockValidate.mockResolvedValue({ valid: true, user: { id: "user-1", email: "a@b.co" } });
  handler.mockImplementation(() => Promise.resolve(NextResponse.json({ ok: true })));
});

describe("withGemini", () => {
  it("runs the handler once every check passes", async () => {
    expect((await route()(request)).status).toBe(200);
    expect(mockHasConsent).toHaveBeenCalledWith("user-1", "ai_processing");
    expect(mockCheck.mock.calls).toEqual([
      ["gemini-minute", "user-1"],
      ["gemini-day", "user-1"],
    ]);
  });

  it("asks for sign-in before anything else", async () => {
    mockValidate.mockResolvedValue({ valid: false, user: null });
    expect((await route()(request)).status).toBe(401);
    expect(mockHasConsent).not.toHaveBeenCalled();
  });

  it.each(["documents", "vault"] as const)("refuses while %s are off", async (need) => {
    const response = await route({ need })(request);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ success: false, code: "not_available" });
    expect(handler).not.toHaveBeenCalled();
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it.each([
    ["is missing", () => mockHasConsent.mockResolvedValue(false)],
    ["cannot be read", () => mockHasConsent.mockRejectedValue(new Error("db down"))],
  ])("refuses when consent %s", async (_case, arrange) => {
    arrange();
    const response = await route()(request);
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("consent_required");
    expect(handler).not.toHaveBeenCalled();
  });

  it.each(["gemini-minute", "gemini-day"])("stops at the %s limit", async (over) => {
    mockCheck.mockImplementation((name) => Promise.resolve(name === over ? deny : allow));
    const response = await route()(request);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(handler).not.toHaveBeenCalled();
  });

  it("does not count reads that call no model", async () => {
    await route({ metered: false })(request);
    expect(mockCheck).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalled();
  });

  it.each([
    [new InteractionOwnershipError(), 404, "This conversation could not be found"],
    [new GeminiConfigurationError(), 503, "AI tools are temporarily unavailable."],
    [new Error("key AIza-secret rejected for project 42"), 502, "It failed."],
    ["a thrown string", 502, "It failed."],
  ])("answers %s without the provider's own words", async (error, statusCode, message) => {
    handler.mockRejectedValue(error);
    const response = await route()(request);
    expect(response.status).toBe(statusCode);
    expect((await response.json()).error).toBe(message);
  });
});

describe("every Gemini route", () => {
  const routes = {
    analyzeDocument,
    creditEvidence,
    liveToken,
    morningBrief,
    podcast,
    research,
    researchStatus,
    simulate,
    transcribeCall,
    vault,
    visualStudio,
  };
  const handlers = Object.entries(routes).flatMap(([name, module]) =>
    Object.entries(module).map(([method, handle]) => [`${method} ${name}`, handle] as const),
  );

  it.each(handlers)("%s is off when gemini_tools is off", async (_name, handle) => {
    flagsOn.clear();
    const response = await (handle as (r: NextRequest) => Promise<Response>)(request);
    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe("not_available");
  });
});

describe("GET status", () => {
  it("reports each switch and the user's consent", async () => {
    flagsOn.add("gemini_evidence_vault");
    mockHasConsent.mockResolvedValue(false);
    expect((await (await status(request)).json()).data).toEqual({
      tools: true,
      documents: false,
      vault: true,
      consent: false,
    });
  });

  it("reports everything off without reading consent when the tools are off", async () => {
    flagsOn.clear();
    expect((await (await status(request)).json()).data).toEqual({
      tools: false,
      documents: false,
      vault: false,
      consent: false,
    });
    expect(mockHasConsent).not.toHaveBeenCalled();
  });
});
