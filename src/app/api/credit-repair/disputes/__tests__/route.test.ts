/**
 * Tests for /api/credit-repair/disputes
 *
 * Coverage:
 * - GET endpoint (fetch all disputes with filtering)
 * - No POST: disputes and their letters are created through /api/disputes
 *   (ADR-0019, slice 9d)
 * - Authentication
 * - Error handling
 */

import { NextRequest } from "next/server";

// Mock dependencies BEFORE importing modules that use them
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: jest.fn().mockResolvedValue("user"),
}));
jest.mock("@/lib/credit-repair/db", () => ({
  db: {
    disputes: {
      getDisputesByUser: jest.fn(),
      getDisputesByStatus: jest.fn(),
      getDisputesByBureau: jest.fn(),
      getDisputeStats: jest.fn(),
    },
  },
}));
jest.mock("@/lib/security/audit-logging");

// Import after mocks are set up
import * as route from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { db } from "@/lib/credit-repair/db";
import { auditLogger } from "@/lib/security/audit-logging";

const { GET } = route;

interface MockRequestOptions {
  method?: string;
  body?: unknown;
}

/**
 * Helper function to create a properly mocked NextRequest
 * This ensures the json() method works correctly in tests
 */
function createMockRequest(url: string, options?: MockRequestOptions) {
  const request = {
    url,
    method: options?.method || "GET",
    json: jest.fn().mockResolvedValue(options?.body || {}),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
  return request;
}

describe("/api/credit-repair/disputes", () => {
  const mockUser = {
    id: "user-123",
    email: "test@example.com",
    name: "Test User",
  };

  const mockDispute = {
    id: "dispute-123",
    userId: "user-123",
    itemType: "late_payment",
    itemDescription: "Late payment on credit card",
    creditorName: "Test Bank",
    accountNumber: "****1234",
    disputeReason: "Not my account",
    strategy: "basic_dispute",
    bureau: "experian",
    status: "draft",
    letterContent: "Dispute letter content...",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    // Mock audit logger
    (auditLogger.logAIInteraction as jest.Mock).mockResolvedValue(undefined);
    (auditLogger.logSecurityEvent as jest.Mock).mockResolvedValue(undefined);
  });

  describe("GET /api/credit-repair/disputes", () => {
    it("should return all disputes for user", async () => {
      // Mock authentication
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: true,
        user: mockUser,
      });

      // Mock database
      (db.disputes.getDisputesByUser as jest.Mock).mockResolvedValue({
        disputes: [mockDispute],
        total: 1,
      });
      (db.disputes.getDisputeStats as jest.Mock).mockResolvedValue({
        total: 1,
        byStatus: { draft: 1 },
        byBureau: { experian: 1 },
      });

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/disputes",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(Array.isArray(data.data.disputes)).toBe(true);
      expect(data.data.disputes[0].id).toBe(mockDispute.id);
      expect(data.data.disputes[0].status).toBe(mockDispute.status);
      expect(data.data.stats).toBeDefined();
      expect(data.data.stats.total).toBe(1);
      expect(db.disputes.getDisputesByUser).toHaveBeenCalledWith(mockUser.id, {
        status: undefined,
        bureau: undefined,
        strategy: undefined,
        limit: 50,
        offset: 0,
      });
    });

    it("should filter disputes by status", async () => {
      // Mock authentication
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: true,
        user: mockUser,
      });

      // Mock database - when status is provided, API calls getDisputesByStatus
      (db.disputes.getDisputesByStatus as jest.Mock).mockResolvedValue([
        mockDispute,
      ]);
      (db.disputes.getDisputeStats as jest.Mock).mockResolvedValue({
        total: 1,
        byStatus: { draft: 1 },
        byBureau: { experian: 1 },
      });

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/disputes?status=draft",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(db.disputes.getDisputesByStatus).toHaveBeenCalledWith(
        mockUser.id,
        "draft",
        50,
      );
    });

    it("should return 401 if not authenticated", async () => {
      // Mock authentication failure
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/disputes",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error).toBe("Unauthorized");
    });
  });
});

describe("negative-auth – /api/credit-repair/disputes (withAuth)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

    it("GET returns 401 when the request is not authenticated (TASK-AUTH-03c)", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      const res = await GET(createMockRequest("http://localhost:3000/api/credit-repair/disputes"));
      expect(res.status).toBe(401);
    });
});

describe("/api/credit-repair/disputes writes nothing", () => {
  it("exports GET alone: disputes and their letters are created through /api/disputes", () => {
    // Next.js answers 405 to a method its route module does not export.
    expect(Object.keys(route).sort()).toEqual(["GET"]);
  });
});
