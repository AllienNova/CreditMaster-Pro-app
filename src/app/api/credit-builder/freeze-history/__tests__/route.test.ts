/**
 * Tests for /api/credit-builder/freeze-history
 *
 * Read-only by design: a freeze log the user can edit is not a log they can
 * show a lender. Written only by `PUT /api/credit-builder/freeze-status`.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

const mockEq = jest.fn();
const mockLimit = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          mockEq(...args);
          return { order: () => ({ limit: mockLimit }) };
        },
      }),
    }),
  }),
}));

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = { id: "user-123", email: "test@example.com", role: "premium" };

function request() {
  const url = "http://localhost:3000/api/credit-builder/freeze-history";
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("GET /api/credit-builder/freeze-history", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    mockLimit.mockResolvedValue({ data: [], error: null });
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated request", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      expect((await GET(request())).status).toBe(401);
    });
  });

  it("scopes the read to the caller", async () => {
    await GET(request());

    expect(mockEq).toHaveBeenCalledWith("user_id", mockUser.id);
  });

  it("returns an empty log rather than failing when nothing is recorded", async () => {
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.history).toEqual([]);
  });

  it("maps a recorded event to the shape the page renders", async () => {
    mockLimit.mockResolvedValue({
      data: [
        {
          id: "evt-1",
          bureau: "experian",
          action: "freeze",
          duration_days: null,
          reason: null,
          occurred_at: "2026-09-01T10:00:00.000Z",
        },
      ],
      error: null,
    });

    const body = await (await GET(request())).json();

    expect(body.history[0]).toEqual({
      id: "evt-1",
      bureau: "experian",
      action: "freeze",
      timestamp: "2026-09-01T10:00:00.000Z",
      duration: undefined,
      reason: undefined,
    });
  });

  it("carries the duration of a temporary lift", async () => {
    mockLimit.mockResolvedValue({
      data: [
        {
          id: "evt-2",
          bureau: "equifax",
          action: "temporary_lift",
          duration_days: 7,
          reason: "Mortgage application",
          occurred_at: "2026-09-02T10:00:00.000Z",
        },
      ],
      error: null,
    });

    const body = await (await GET(request())).json();

    expect(body.history[0].duration).toBe(7);
    expect(body.history[0].reason).toBe("Mortgage application");
  });

  it("marks the log as self-reported", async () => {
    expect((await (await GET(request())).json()).selfReported).toBe(true);
  });

  it("fails loudly rather than reporting an empty log on a read error", async () => {
    mockLimit.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    expect((await GET(request())).status).toBe(500);
  });
});
