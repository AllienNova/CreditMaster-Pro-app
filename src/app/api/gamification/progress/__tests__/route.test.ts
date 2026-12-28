/**
 * Negative-auth tests for /api/gamification/progress (TASK-AUTH-03f)
 */

import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockUpdateStreak = jest.fn();
const mockAwardXp = jest.fn();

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
  getGamificationEngine: () => ({
    updateStreak: (...args: unknown[]) => mockUpdateStreak(...args),
    awardXp: (...args: unknown[]) => mockAwardXp(...args),
  }),
}));

import { GET, POST } from "../route";

function createMockRequest(method = "GET"): NextRequest {
  const url = "http://localhost:3000/api/gamification/progress";
  return {
    url,
    method,
    json: jest.fn().mockResolvedValue({}),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/gamification/progress", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
  });

  it("GET returns 401 when the request is not authenticated", async () => {
    const res = await GET(createMockRequest("GET"));
    expect(res.status).toBe(401);
  });

  it("POST returns 401 when the request is not authenticated", async () => {
    const res = await POST(createMockRequest("POST"));
    expect(res.status).toBe(401);
  });
});

describe("POST /api/gamification/progress (daily check-in)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "user-1", email: "a@example.test" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
    mockAwardXp.mockResolvedValue({ xpEarned: 10, levelUp: false });
  });

  it("pays XP for the first check-in of the day", async () => {
    mockUpdateStreak.mockResolvedValue({ alreadyRecordedToday: false });
    const body = await (await POST(createMockRequest("POST"))).json();
    expect(body.xpEarned).toBe(10);
    expect(mockAwardXp).toHaveBeenCalledWith(
      "user-1",
      10,
      "Daily login",
      "daily_login",
    );
  });

  it("pays nothing for a repeat", async () => {
    mockUpdateStreak.mockResolvedValue({ alreadyRecordedToday: true });
    const res = await POST(createMockRequest("POST"));
    expect(res.status).toBe(200);
    expect((await res.json()).xpEarned).toBe(0);
    expect(mockAwardXp).not.toHaveBeenCalled();
  });
});
