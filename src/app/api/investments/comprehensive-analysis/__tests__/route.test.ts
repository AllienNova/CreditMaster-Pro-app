/** /api/investments/comprehensive-analysis: guarded, and withdrawn for everyone. */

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

import { GET, POST } from "../route";

const URL_UNDER_TEST = "http://localhost:3000/api/investments/comprehensive-analysis";
const request = (method: string) =>
  ({
    url: URL_UNDER_TEST,
    method,
    json: async () => ({ symbol: "AAPL" }),
    headers: new Headers(),
    nextUrl: new URL(URL_UNDER_TEST),
  }) as unknown as NextRequest;

describe.each([
  ["GET", GET],
  ["POST", POST],
])("%s /api/investments/comprehensive-analysis", (method, handler) => {
  it("answers 401 when signed out", async () => {
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
    expect((await handler(request(method))).status).toBe(401);
  });

  it("answers 501 when signed in, with no signal or score", async () => {
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "user-1", email: "a@example.test" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
    const res = await handler(request(method));
    expect(res.status).toBe(501);
    expect(JSON.stringify(await res.json())).not.toMatch(
      /signal|score|confidence/i,
    );
  });
});
