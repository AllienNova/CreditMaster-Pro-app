/**
 * Negative-auth tests for /api/gamification/quests (TASK-AUTH-03f)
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
const mockGetDailyQuests = jest.fn();
jest.mock("@/lib/gamification", () => ({
  getGamificationEngine: () => ({
    getDailyQuests: (...args: unknown[]) => mockGetDailyQuests(...args),
  }),
}));

import { GET, POST } from "../route";

function createMockRequest(method = "GET"): NextRequest {
  const url = "http://localhost:3000/api/gamification/quests";
  return {
    url,
    method,
    json: jest.fn().mockResolvedValue({}),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/gamification/quests", () => {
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

describe("GET /api/gamification/quests", () => {
  beforeEach(() => {
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "u1", email: "u1@example.test" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
  });

  it("reports each quest's own progress and the XP still to earn", async () => {
    mockGetDailyQuests.mockResolvedValue({
      quests: [
        { id: "a", xpReward: 10 },
        { id: "b", xpReward: 25 },
      ],
      progress: { a: 100 },
      completedAt: { a: "2026-12-27T09:00:00Z" },
    });
    const body = await (await GET(createMockRequest())).json();
    expect(mockGetDailyQuests).toHaveBeenCalledWith("u1");
    expect(body).toMatchObject({ completedToday: 1, totalToday: 2, availableXp: 25 });
    expect(body.today[0]).toMatchObject({
      isCompleted: true,
      completedAt: "2026-12-27T09:00:00Z",
    });
    expect(body.today[1]).toMatchObject({
      isCompleted: false,
      completedAt: null,
      progressValue: 0,
    });
  });

  it("answers 500 when the quests cannot be read", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockGetDailyQuests.mockRejectedValue(new Error("down"));
    expect((await GET(createMockRequest())).status).toBe(500);
  });
});
