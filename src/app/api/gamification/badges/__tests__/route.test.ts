/**
 * Negative-auth tests for /api/gamification/badges (TASK-AUTH-03f)
 */

import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) =>
      mockValidateFromHeaders(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/gamification", () => ({
  getGamificationEngine: jest.fn(),
}));

import { getGamificationEngine } from "@/lib/gamification";
import * as route from "../route";

const { GET } = route;

function createMockRequest(method = "GET"): NextRequest {
  const url = "http://localhost:3000/api/gamification/badges";
  return {
    url,
    method,
    json: jest.fn().mockResolvedValue({}),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/gamification/badges", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
  });

  it("GET returns 401 when the request is not authenticated", async () => {
    const res = await GET(createMockRequest("GET"));
    expect(res.status).toBe(401);
  });
});

describe("/api/gamification/badges", () => {
  const badge = (id: string, category: string) => ({ id, category });

  beforeEach(() => {
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "user-1", email: "a@example.test" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
  });

  it("passes on the stored dates and progress, and counts by category", async () => {
    const badges = {
      earned: [{ badge: badge("b1", "savings"), earnedAt: "2025-03-04T00:00:00Z" }],
      inProgress: [{ badge: badge("b2", "debt"), progressPercent: 25 }],
      locked: [badge("b3", "tax")],
    };
    const getUserBadges = jest.fn().mockResolvedValue(badges);
    jest.mocked(getGamificationEngine).mockReturnValue({ getUserBadges } as never);

    const res = await GET(createMockRequest());
    const body = await res.json();

    expect(getUserBadges).toHaveBeenCalledWith("user-1");
    expect(body).toMatchObject(badges);
    expect(body.stats).toMatchObject({ totalEarned: 1, totalAvailable: 3 });
    expect(body.stats.byCategory).toMatchObject({ savings: 1, debt: 0 });
  });

  it("answers 500 when the badges cannot be read", async () => {
    jest.mocked(getGamificationEngine).mockReturnValue({
      getUserBadges: jest.fn().mockRejectedValue(new Error("read failed")),
    } as never);
    expect((await GET(createMockRequest())).status).toBe(500);
  });

  it("has no way for a user to award themselves a badge", () => {
    expect(route).not.toHaveProperty("POST");
  });
});
