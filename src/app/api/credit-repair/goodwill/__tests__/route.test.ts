/**
 * Tests for Goodwill Letter API Route
 *
 * Tests:
 * - GET /api/credit-repair/goodwill
 * - POST /api/credit-repair/goodwill
 */

import { NextRequest } from "next/server";

// Mock dependencies BEFORE importing modules that use them
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: jest.fn().mockResolvedValue("user"),
}));
jest.mock("@/lib/credit-repair/db", () => ({
  db: {
    goodwill: {
      getGoodwillLettersByUser: jest.fn(),
      getGoodwillLetterStats: jest.fn(),
      createGoodwillLetter: jest.fn(),
    },
  },
}));
jest.mock("@/lib/credit-repair", () => ({
  negotiationService: {
    generateGoodwillLetter: jest.fn(),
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
import { negotiationService } from "@/lib/credit-repair";
import { loadMailingIdentity } from "@/lib/credit-repair/mailing-identity";
import { todayInUtc } from "@/lib/letters/letter-parts";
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

describe("/api/credit-repair/goodwill", () => {
  const mockUser = {
    id: "user-123",
    email: "test@example.com",
    name: "Test User",
  };
  const mockLetter = {
    id: "letter-123",
    userId: "user-123",
    accountId: "account-123",
    creditorName: "Test Bank",
    latePaymentDate: new Date("2024-01-15"),
    reason: "Medical emergency",
    letterContent: "Dear Test Bank...",
    status: "draft",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (auditLogger.logAIInteraction as jest.Mock).mockResolvedValue(undefined);
    (auditLogger.logSecurityEvent as jest.Mock).mockResolvedValue(undefined);
  });

  describe("GET /api/credit-repair/goodwill", () => {
    beforeEach(() => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: true,
        user: mockUser,
      });
    });

    it("should return all goodwill letters for user", async () => {
      // Mock database - route expects { letters, total }
      (db.goodwill.getGoodwillLettersByUser as jest.Mock).mockResolvedValue({
        letters: [mockLetter],
        total: 1,
      });
      (db.goodwill.getGoodwillLetterStats as jest.Mock).mockResolvedValue({
        total: 1,
        byStatus: { draft: 1 },
      });

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/goodwill",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.letters).toHaveLength(1);
      expect(data.data.stats).toBeDefined();
      expect(data.data.pagination).toBeDefined();
    });

    it("should filter letters by status", async () => {
      // Mock database - route expects { letters, total }
      (db.goodwill.getGoodwillLettersByUser as jest.Mock).mockResolvedValue({
        letters: [mockLetter],
        total: 1,
      });
      (db.goodwill.getGoodwillLetterStats as jest.Mock).mockResolvedValue({
        total: 1,
        byStatus: { draft: 1 },
      });

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/goodwill?status=draft",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(db.goodwill.getGoodwillLettersByUser).toHaveBeenCalledWith(
        mockUser.id,
        {
          status: "draft",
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
        "http://localhost:3000/api/credit-repair/goodwill",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error).toBe("Unauthorized");
    });

    it("should return 500 on database error", async () => {
      (db.goodwill.getGoodwillLettersByUser as jest.Mock).mockRejectedValue(
        new Error("Database error"),
      );

      const request = createMockRequest(
        "http://localhost:3000/api/credit-repair/goodwill",
      );
      const response = await GET(request);
      const data = await response.json();

      expect(response.status).toBe(500);
      expect(data.error).toBe("Failed to get goodwill letters");
    });
  });

  describe("POST /api/credit-repair/goodwill", () => {
    const identity = {
      fullName: "Quinn Example",
      address: "1 Test Lane\nTestville, TX 75001",
    };
    const LETTER = "Quinn Example\n1 Test Lane\n...\n\nSincerely,\n\nQuinn Example";
    const URL_ = "http://localhost:3000/api/credit-repair/goodwill";

    function generateBody(overrides: Record<string, unknown> = {}) {
      return {
        creditorName: "Test Bank",
        latePaymentDate: "2024-01-15",
        letterDate: todayInUtc(new Date()),
        reason: "Medical emergency",
        accountNumber: "****4821",
        ...overrides,
      };
    }

    async function post(body: unknown) {
      const response = await POST(
        createMockRequest(URL_, { method: "POST", body }),
      );
      return { status: response.status, data: await response.json() };
    }

    beforeEach(() => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: true,
        user: mockUser,
      });
      (loadMailingIdentity as jest.Mock).mockResolvedValue({
        complete: true,
        identity,
      });
      (negotiationService.generateGoodwillLetter as jest.Mock).mockResolvedValue(
        LETTER,
      );
      (db.goodwill.createGoodwillLetter as jest.Mock).mockResolvedValue(
        mockLetter,
      );
    });

    it("writes the letter from the caller's own profile and saves it", async () => {
      const body = generateBody();

      const { status, data } = await post(body);

      expect(status).toBe(201);
      expect(data.success).toBe(true);
      expect(data.data.id).toBe(mockLetter.id);
      expect(loadMailingIdentity).toHaveBeenCalledWith(mockUser.id);
      expect(negotiationService.generateGoodwillLetter).toHaveBeenCalledWith({
        sender: identity,
        creditorName: "Test Bank",
        latePaymentDate: "2024-01-15",
        letterDate: body.letterDate,
        reason: "Medical emergency",
        accountLast4: "4821",
      });
      expect(db.goodwill.createGoodwillLetter).toHaveBeenCalledWith({
        userId: mockUser.id,
        creditorName: "Test Bank",
        accountNumber: "4821",
        latePaymentDate: new Date("2024-01-15T00:00:00Z"),
        reason: "Medical emergency",
        letterContent: LETTER,
        status: "draft",
      });
      // The letter used to be signed with this.
      expect(
        JSON.stringify(
          (negotiationService.generateGoodwillLetter as jest.Mock).mock.calls,
        ),
      ).not.toContain(mockUser.email);
    });

    it("passes on the customer's stated history and their own account of it", async () => {
      await post(
        generateBody({
          circumstances: "I was in hospital for three weeks.",
          customerFor: "5+",
          otherLatePayments: "none",
        }),
      );

      expect(negotiationService.generateGoodwillLetter).toHaveBeenCalledWith(
        expect.objectContaining({
          circumstances: "I was in hospital for three weeks.",
          customerFor: "5+",
          otherLatePayments: "none",
        }),
      );
    });

    // What the customer typed goes to the external model; their identity and
    // account number never do (ADR-0019).
    it.each([
      ["creditorName", "Test Bank 73190042556", "The creditor name contains a long number"],
      ["reason", "Quinn Example was in hospital", "The reason for the late payment contains your name"],
      ["circumstances", "Bills went to 1 Test Lane late", "Your account of what happened contains your address"],
    ])("refuses %s that identifies the customer, before writing anything", async (field, value, start) => {
      const { status, data } = await post(generateBody({ [field]: value }));

      expect(status).toBe(400);
      expect(data.error).toMatch(new RegExp(`^${start}\\b.*Take it out:`));
      expect(negotiationService.generateGoodwillLetter).not.toHaveBeenCalled();
      expect(db.goodwill.createGoodwillLetter).not.toHaveBeenCalled();
    });

    it("saves a letter the customer wrote whole as they wrote it: no model reads it", async () => {
      const { status } = await post(
        generateBody({
          generateLetter: false,
          letterContent: "Quinn Example\n1 Test Lane\n\nPlease remove the late payment.",
          reason: "Quinn Example was in hospital",
        }),
      );

      expect(status).toBe(201);
      expect(negotiationService.generateGoodwillLetter).not.toHaveBeenCalled();
    });

    it("dates the letter today in UTC when the client sends no date", async () => {
      jest.useFakeTimers({
        now: new Date("2026-10-23T23:30:00Z"),
        // Only the clock is pinned; the response body is read through timers.
        doNotFake: [
          "nextTick",
          "queueMicrotask",
          "setImmediate",
          "clearImmediate",
          "setTimeout",
          "clearTimeout",
          "setInterval",
          "clearInterval",
        ],
      });
      try {
        const { status } = await post(generateBody({ letterDate: undefined }));
        expect(status).toBe(201);
      } finally {
        jest.useRealTimers();
      }

      expect(negotiationService.generateGoodwillLetter).toHaveBeenCalledWith(
        expect.objectContaining({ letterDate: "2026-10-23" }),
      );
    });

    it("refuses to write a letter without the caller's name, and never borrows their email", async () => {
      (loadMailingIdentity as jest.Mock).mockResolvedValue({
        complete: false,
        missing: ["full_name"],
      });

      const { status, data } = await post(generateBody());

      expect(status).toBe(422);
      expect(data).toEqual({
        error:
          "A goodwill letter is signed with your full name and carries your address as its return address. Add your full name in Settings → Profile.",
        reason: "profile_incomplete",
        missing: ["full_name"],
      });
      expect(negotiationService.generateGoodwillLetter).not.toHaveBeenCalled();
      expect(db.goodwill.createGoodwillLetter).not.toHaveBeenCalled();
    });

    it("names every field the profile is missing", async () => {
      (loadMailingIdentity as jest.Mock).mockResolvedValue({
        complete: false,
        missing: ["full_name", "address"],
      });

      const { status, data } = await post(generateBody());

      expect(status).toBe(422);
      expect(data.error).toMatch(
        /Add your full name and mailing address in Settings → Profile\.$/,
      );
      expect(data.missing).toEqual(["full_name", "address"]);
    });

    it("fails when the profile cannot be read, and writes nothing", async () => {
      (loadMailingIdentity as jest.Mock).mockRejectedValue(
        new Error("connection refused"),
      );

      const { status, data } = await post(generateBody());

      expect(status).toBe(500);
      expect(data.error).toBe("Failed to create goodwill letter");
      expect(negotiationService.generateGoodwillLetter).not.toHaveBeenCalled();
      expect(db.goodwill.createGoodwillLetter).not.toHaveBeenCalled();
    });

    it.each([
      [{ creditorName: undefined }, /^creditorName is required$/],
      [{ creditorName: "   " }, /^creditorName is required$/],
      [{ creditorName: "x".repeat(121) }, /creditorName must be at most 120/],
      [{ reason: undefined }, /^reason is required$/],
      [{ reason: "x".repeat(501) }, /reason must be at most 500/],
      [{ latePaymentDate: undefined }, /^latePaymentDate is required$/],
      [{ latePaymentDate: "15/01/2024" }, /latePaymentDate must be a date/],
      [{ latePaymentDate: "2999-01-01" }, /latePaymentDate cannot be after/],
      [{ letterDate: "2001-01-01" }, /letterDate must be today/],
      [{ accountNumber: undefined }, /last four digits/],
      [{ accountNumber: "48a1" }, /last four digits/],
      [{ customerFor: "decades" }, /customerFor must be one of/],
      [{ otherLatePayments: "lots" }, /otherLatePayments must be one of/],
      [{ circumstances: "x".repeat(1001) }, /circumstances must be at most 1000/],
      [{ generateLetter: "yes" }, /generateLetter must be true or false/],
    ])("refuses %p before reading the profile", async (overrides, message) => {
      const { status, data } = await post(generateBody(overrides));

      expect(status).toBe(400);
      expect(data.error).toMatch(message);
      expect(loadMailingIdentity).not.toHaveBeenCalled();
      expect(db.goodwill.createGoodwillLetter).not.toHaveBeenCalled();
    });

    it("refuses a body that is not JSON", async () => {
      const request = createMockRequest(URL_, { method: "POST" });
      (request.json as jest.Mock).mockRejectedValue(
        new SyntaxError("Unexpected token"),
      );

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe("Request body must be JSON");
    });

    it("saves a letter the user wrote without reading their profile", async () => {
      const { status } = await post({
        creditorName: "Test Bank",
        latePaymentDate: "2024-01-15",
        reason: "Medical emergency",
        accountNumber: "****4821",
        generateLetter: false,
        letterContent: "Dear Test Bank, I am writing to request...",
      });

      expect(status).toBe(201);
      expect(loadMailingIdentity).not.toHaveBeenCalled();
      expect(negotiationService.generateGoodwillLetter).not.toHaveBeenCalled();
      expect(db.goodwill.createGoodwillLetter).toHaveBeenCalledWith(
        expect.objectContaining({
          accountNumber: "4821",
          letterContent: "Dear Test Bank, I am writing to request...",
        }),
      );
    });

    it("refuses account digits it cannot read on a letter the user wrote", async () => {
      const { status, data } = await post({
        creditorName: "Test Bank",
        latePaymentDate: "2024-01-15",
        reason: "Medical emergency",
        accountNumber: "48a",
        generateLetter: false,
        letterContent: "Dear Test Bank, I am writing to request...",
      });

      expect(status).toBe(400);
      expect(data.error).toMatch(/last four digits/);
      expect(db.goodwill.createGoodwillLetter).not.toHaveBeenCalled();
    });

    it("saves a letter the user wrote with no account number at all", async () => {
      const { status } = await post({
        creditorName: "Test Bank",
        latePaymentDate: "2024-01-15",
        reason: "Medical emergency",
        generateLetter: false,
        letterContent: "Dear Test Bank, I am writing to request...",
      });

      expect(status).toBe(201);
      expect(db.goodwill.createGoodwillLetter).toHaveBeenCalledWith(
        expect.objectContaining({ accountNumber: undefined }),
      );
    });

    it("requires the letter's text when it is not generated", async () => {
      const { status, data } = await post({
        creditorName: "Test Bank",
        latePaymentDate: "2024-01-15",
        reason: "Medical emergency",
        generateLetter: false,
      });

      expect(status).toBe(400);
      expect(data.error).toBe(
        "Letter content is required when generateLetter is false",
      );
    });

    it("keeps the account number and the sender's details out of the audit log", async () => {
      await post(generateBody({ circumstances: "I was in hospital." }));

      const logged = JSON.stringify(
        (auditLogger.logAIInteraction as jest.Mock).mock.calls,
      );
      expect(logged).toContain("Test Bank");
      expect(logged).not.toContain("4821");
      expect(logged).not.toContain("Test Lane");
      expect(logged).not.toContain("hospital");
    });

    it("should return 401 if not authenticated", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });

      const { status, data } = await post(generateBody());

      expect(status).toBe(401);
      expect(data.error).toBe("Unauthorized");
    });

    it("should return 500 on service error", async () => {
      (negotiationService.generateGoodwillLetter as jest.Mock).mockRejectedValue(
        new Error("Service error"),
      );

      const { status, data } = await post(generateBody());

      expect(status).toBe(500);
      expect(data.error).toBe("Failed to create goodwill letter");
      expect(db.goodwill.createGoodwillLetter).not.toHaveBeenCalled();
    });
  });
});

describe("negative-auth – /api/credit-repair/goodwill (withAuth)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

    it("GET returns 401 when the request is not authenticated (TASK-AUTH-03c)", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      const res = await GET(createMockRequest("http://localhost:3000/api/credit-repair/goodwill"));
      expect(res.status).toBe(401);
    });

    it("POST returns 401 when the request is not authenticated (TASK-AUTH-03c)", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      const res = await POST(createMockRequest("http://localhost:3000/api/credit-repair/goodwill", { method: "POST" }));
      expect(res.status).toBe(401);
    });
});
