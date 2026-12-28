/**
 * Tests for Pay-for-Delete Negotiation API Route
 *
 * Tests:
 * - GET /api/credit-repair/negotiate
 * - POST /api/credit-repair/negotiate
 */

import { NextRequest } from "next/server";

// Mock dependencies BEFORE importing modules that use them
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: jest.fn().mockResolvedValue("user"),
}));
jest.mock("@/lib/credit-repair/db", () => ({
  db: {
    negotiations: {
      getNegotiationsByUser: jest.fn(),
      getNegotiationStats: jest.fn(),
      createNegotiation: jest.fn(),
    },
  },
}));
jest.mock("@/lib/credit-repair/mailing-identity", () => ({
  loadMailingIdentity: jest.fn(),
}));
jest.mock("@/lib/security/audit-logging");

// Import after mocks are set up
import { GET, POST } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { db } from "@/lib/credit-repair/db";
import { loadMailingIdentity } from "@/lib/credit-repair/mailing-identity";
import { auditLogger } from "@/lib/security/audit-logging";

interface MockRequestOptions {
  method?: string;
  body?: unknown;
}

// Helper function to create mock NextRequest
function createMockRequest(urlString: string, options?: MockRequestOptions) {
  const parsedUrl = new URL(urlString);
  const request = {
    url: urlString,
    method: options?.method || "GET",
    json: jest.fn().mockResolvedValue(options?.body || {}),
    headers: new Headers(),
    nextUrl: parsedUrl,
  } as unknown as NextRequest;
  return request;
}

describe("/api/credit-repair/negotiate", () => {
  const mockUser = {
    id: "user-123",
    email: "test@example.com",
    name: "Test User",
  };
  const mockNegotiation = {
    id: "negotiation-123",
    userId: "user-123",
    collectionId: "collection-123",
    collectionAgency: "Test Collections",
    currentBalance: 5000,
    targetSettlement: 40,
    status: "draft",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (auditLogger.logAIInteraction as jest.Mock).mockResolvedValue(undefined);
    (auditLogger.logSecurityEvent as jest.Mock).mockResolvedValue(undefined);
  });

  describe("GET /api/credit-repair/negotiate", () => {
    beforeEach(() => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: true,
        user: mockUser,
      });
    });

    it("should return all negotiations for user", async () => {
      // Mock database - route expects { negotiations, total }
      (db.negotiations.getNegotiationsByUser as jest.Mock).mockResolvedValue({
        negotiations: [mockNegotiation],
        total: 1,
      });
      (db.negotiations.getNegotiationStats as jest.Mock).mockResolvedValue({
        total: 1,
        byStatus: { draft: 1 },
      });

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/negotiate",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.negotiations).toHaveLength(1);
      expect(data.data.stats).toBeDefined();
      expect(data.data.pagination).toBeDefined();
    });

    it("should filter negotiations by status", async () => {
      // Mock database - route expects { negotiations, total }
      (db.negotiations.getNegotiationsByUser as jest.Mock).mockResolvedValue({
        negotiations: [mockNegotiation],
        total: 1,
      });
      (db.negotiations.getNegotiationStats as jest.Mock).mockResolvedValue({
        total: 1,
        byStatus: { draft: 1 },
      });

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/negotiate?status=draft",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(200);
      // Route maps 'draft' to 'pending' status
      expect(db.negotiations.getNegotiationsByUser).toHaveBeenCalledWith(
        mockUser.id,
        {
          status: "pending",
          limit: 50,
          offset: 0,
        },
      );
    });

    it("should return 401 if not authenticated", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/negotiate",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error).toBe("Unauthorized");
    });

    it("should return 500 on database error", async () => {
      (db.negotiations.getNegotiationsByUser as jest.Mock).mockRejectedValue(
        new Error("Database error"),
      );

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/negotiate",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(500);
      expect(data.error).toBe("Failed to get negotiations");
    });
  });

  describe("POST /api/credit-repair/negotiate", () => {
    const createNegotiation = db.negotiations.createNegotiation as jest.Mock;
    const identity = jest.mocked(loadMailingIdentity);
    const VALID = {
      collectionId: "REF-1",
      collectionAgency: "Test Collections",
      currentBalance: 5000,
    };
    const post = (body: unknown) =>
      POST(
        createMockRequest("http://localhost:3000/api/credit-repair/negotiate", {
          method: "POST",
          body,
        }),
      );

    beforeEach(() => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: true,
        user: mockUser,
      });
      identity.mockResolvedValue({
        complete: true,
        identity: { fullName: "Dana Example", address: "1 Test Lane" },
      });
      createNegotiation.mockResolvedValue(mockNegotiation);
    });

    it("saves scripts signed from the profile, at the offer chosen", async () => {
      const response = await post({ ...VALID, targetSettlement: 25 });
      const data = await response.json();

      expect(response.status).toBe(201);
      expect(data.data.negotiation.id).toBe(mockNegotiation.id);
      expect(data.data.settlement).toEqual({
        settlementAmount: 1250,
        percentage: 25,
        savings: 3750,
      });
      expect(loadMailingIdentity).toHaveBeenCalledWith(mockUser.id);

      const saved = createNegotiation.mock.calls[0][0];
      expect(saved).toMatchObject({ settlementPercentage: 25, settlementAmount: 1250 });
      const letter: string = saved.scripts.letterScript;
      expect(letter).toMatch(/^Dana Example\n1 Test Lane/);
      expect(letter).toContain("$1250.00 (25% of the current balance)");
      expect(letter).not.toMatch(/hardship/i);
    });

    it("claims hardship only when the caller confirms it", async () => {
      await post({ ...VALID, financialHardship: true });
      expect(createNegotiation.mock.calls[0][0].scripts.letterScript).toMatch(/hardship/i);
    });

    it("asks for the profile name and address instead of signing with the email", async () => {
      identity.mockResolvedValue({ complete: false, missing: ["full_name", "address"] });
      const response = await post(VALID);

      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({
        reason: "profile_incomplete",
        error: expect.stringContaining("full name and mailing address"),
      });
      expect(createNegotiation).not.toHaveBeenCalled();
    });

    it("saves without scripts, and without needing a profile", async () => {
      const response = await post({ ...VALID, generateScript: false });

      expect(response.status).toBe(201);
      expect(identity).not.toHaveBeenCalled();
      expect(createNegotiation.mock.calls[0][0].scripts).toBeUndefined();
    });

    it.each([
      ["no agency", { collectionAgency: undefined }, /collection agency is required/],
      ["a negative balance", { currentBalance: -5 }, /more than 0/],
      ["a balance sent as text", { currentBalance: "5000" }, /must be a number/],
      ["dollars sent as a percentage", { targetSettlement: 2500 }, /more than 100%/],
      ["no offer", { targetSettlement: 0 }, /at least 1%/],
      ["another day's date", { letterDate: "2020-01-01" }, /today's date/],
    ])("refuses %s", async (_name, over, message) => {
      const response = await post({ ...VALID, ...over });
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(message);
      expect(createNegotiation).not.toHaveBeenCalled();
    });

    it("should return 401 if not authenticated", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      const response = await post(VALID);
      expect(response.status).toBe(401);
      expect((await response.json()).error).toBe("Unauthorized");
    });

    it("answers 500 when the negotiation cannot be saved", async () => {
      createNegotiation.mockRejectedValue(new Error("database down"));
      const response = await post(VALID);
      expect(response.status).toBe(500);
      expect((await response.json()).error).toBe("Failed to create negotiation");
    });
  });
});

describe("negative-auth – /api/credit-repair/negotiate (withAuth)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

    it("GET returns 401 when the request is not authenticated (TASK-AUTH-03c)", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      const res = await GET(createMockRequest("http://localhost:3000/api/credit-repair/negotiate"));
      expect(res.status).toBe(401);
    });

    it("POST returns 401 when the request is not authenticated (TASK-AUTH-03c)", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      const res = await POST(createMockRequest("http://localhost:3000/api/credit-repair/negotiate", { method: "POST" }));
      expect(res.status).toBe(401);
    });
});
