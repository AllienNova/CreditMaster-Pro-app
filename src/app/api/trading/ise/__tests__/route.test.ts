/**
 * Negative-auth tests for /api/trading/ise (TASK-AUTH-03e)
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
const mockForceAdd = jest.fn((..._args: unknown[]) => true);
jest.mock("@/lib/trading", () => ({
  createRankingService: jest.fn(() => ({})),
  createRotationService: jest.fn(() => ({
    forceAdd: (...args: unknown[]) => mockForceAdd(...args),
    getActiveSymbols: () => ["AAPL"],
  })),
  createISERiskGating: jest.fn(() => ({})),
}));

import { GET, POST } from "../route";

function createMockRequest(url: string, method = "GET"): NextRequest {
  return {
    url,
    method,
    json: jest.fn().mockResolvedValue({}),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/trading/ise", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
  });

  it("GET returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await GET(
      createMockRequest("http://localhost:3000/api/trading/ise"),
    );
    expect(res.status).toBe(401);
  });

  it("POST returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await POST(
      createMockRequest("http://localhost:3000/api/trading/ise", "POST"),
    );
    expect(res.status).toBe(401);
  });
});

describe("changing the shared selection settings", () => {
  const add = () =>
    POST({
      ...createMockRequest("http://localhost:3000/api/trading/ise", "POST"),
      json: async () => ({ action: "forceAdd", symbol: "AAPL" }),
    } as unknown as NextRequest);

  beforeEach(() => {
    mockForceAdd.mockClear().mockReturnValue(true);
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "u-1", email: "u@example.test", aal: "aal2" },
    });
  });

  it.each(["user", "premium"])("refuses a %s", async (role) => {
    mockResolveRoleFromDb.mockResolvedValue(role);
    expect((await add()).status).toBe(403);
    expect(mockForceAdd).not.toHaveBeenCalled();
  });

  it("lets an admin", async () => {
    mockResolveRoleFromDb.mockResolvedValue("admin");
    expect((await add()).status).toBe(200);
    expect(mockForceAdd).toHaveBeenCalled();
  });
});
