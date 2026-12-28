/**
 * @jest-environment node
 *
 * /api/financial/health-score/v2 is retired: it stays behind the same guard and
 * never returns a score.
 */

const mockValidate = jest.fn();
const mockResolveRole = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) => mockValidate(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRole(...args),
}));

import { NextRequest } from "next/server";
import { GET, POST } from "../route";

const request = () =>
  new NextRequest("http://localhost:3000/api/financial/health-score/v2");

describe.each([
  ["GET", GET],
  ["POST", POST],
])("%s /api/financial/health-score/v2", (_method, handler) => {
  it("returns 401 when the request is not authenticated", async () => {
    mockValidate.mockResolvedValue({ valid: false, user: null });
    expect((await handler(request())).status).toBe(401);
  });

  it("returns no score to a signed-in user", async () => {
    mockValidate.mockResolvedValue({
      valid: true,
      user: { id: "user-1", email: "user@example.com" },
    });
    mockResolveRole.mockResolvedValue("premium");
    const res = await handler(request());
    expect(res.status).toBe(501);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.data).toBeUndefined();
  });
});
