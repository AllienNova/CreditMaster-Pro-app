/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

// ── Mocks ────────────────────────────────────────────────────────────────────

// Routes wrapped in withRole("admin") (TASK-AUTH-03a); guard resolves auth via
// jwtValidation.validateFromHeaders + resolveRoleFromDb.
const mockValidate = jest.fn();
const mockResolveRole = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: any[]) => mockValidate(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: any[]) => mockResolveRole(...args),
}));

const mockSelect = jest.fn();
const mockFrom = jest.fn();
const mockListUsers = jest.fn();
const mockCreateClient = jest.fn();

jest.mock("@supabase/supabase-js", () => ({
  createClient: (...args: any[]) => mockCreateClient(...args),
}));

// ── Import AFTER mocks ──────────────────────────────────────────────────────

import * as routeModule from "../route";
import { GET } from "../route";
import { NextRequest } from "next/server";

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeRequest(
  url?: string,
  options?: { method?: string; body?: Record<string, unknown> },
): NextRequest {
  const absoluteUrl =
    url || "http://localhost:3000/api/admin/subscriptions";
  const init: RequestInit = { method: options?.method || "GET" };
  if (options?.body) {
    init.method = options.method || "DELETE";
    init.body = JSON.stringify(options.body);
    init.headers = { "Content-Type": "application/json" };
  }
  return new NextRequest(absoluteUrl, init as never);
}

const ENV_BACKUP = { ...process.env };

// ── Setup ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...ENV_BACKUP };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";

  // Default: auth passes (admin)
  mockValidate.mockResolvedValue({
    valid: true,
    user: { id: "admin-1", email: "admin@fynvita.com" },
  });
  mockResolveRole.mockResolvedValue("admin");
});

afterAll(() => {
  process.env = ENV_BACKUP;
});

// ═══════════════════════════════════════════════════════════════════════════════
//  GET /api/admin/subscriptions
// ═══════════════════════════════════════════════════════════════════════════════
describe("Admin Subscriptions API – GET", () => {
  describe("negative-auth", () => {
    it("should return 401 when the request is not authenticated", async () => {
      mockValidate.mockResolvedValue({ valid: false, user: null });

      const res = await GET(makeRequest());
      expect(res.status).toBe(401);
    });

    it("should return 403 when the authenticated user is not an admin", async () => {
      mockValidate.mockResolvedValue({
        valid: true,
        user: { id: "user-1", email: "user@example.com" },
      });
      mockResolveRole.mockResolvedValue("user");

      const res = await GET(makeRequest());
      expect(res.status).toBe(403);
    });
  });

  it("should return 503 when env vars are missing (never fabricated data)", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.error).toMatch(/database not configured/i);
    expect(body.subscriptions).toBeUndefined();
  });

  it("should return subscriptions from Supabase when env is configured", async () => {
    const mockSubscriptions = [
      {
        id: "sub-1",
        user_id: "user-1",
        plan: "premium",
        status: "active",
        profiles: { full_name: "Test User" },
      },
    ];

    mockSelect.mockReturnValue({
      order: jest.fn().mockResolvedValue({
        data: mockSubscriptions,
        error: null,
      }),
    });

    mockFrom.mockReturnValue({
      select: mockSelect,
    });

    mockListUsers.mockResolvedValue({
      data: { users: [{ id: "user-1", email: "test@example.com" }] },
      error: null,
    });

    mockCreateClient.mockReturnValue({
      from: mockFrom,
      auth: { admin: { listUsers: mockListUsers } },
    });

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.subscriptions).toBeDefined();
  });

  it("should return 500 when Supabase query fails", async () => {
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnValue({
        order: jest.fn().mockResolvedValue({
          data: null,
          error: { message: "Query failed" },
        }),
      }),
    });

    mockCreateClient.mockReturnValue({
      from: mockFrom,
      auth: { admin: { listUsers: mockListUsers } },
    });

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBeDefined();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  No DELETE: the cancel this route had never reached Stripe
// ═══════════════════════════════════════════════════════════════════════════════
describe("Admin Subscriptions API – no cancel", () => {
  it("offers no DELETE, so no admin cancel can bypass Stripe", () => {
    // It wrote "canceled" to the row and returned success while Stripe kept
    // charging the customer. Admins cancel in the Stripe Dashboard, and the
    // subscription sync records it (ADR-0016). Next.js answers 405.
    expect("DELETE" in routeModule).toBe(false);
  });
});
