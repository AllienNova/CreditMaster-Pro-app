/** @jest-environment node */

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
import { GET } from "../route";

const request = () =>
  new NextRequest("http://localhost:3000/api/credit-builder/secured-cards");

describe("GET /api/credit-builder/secured-cards", () => {
  it("returns 401 when the request is not authenticated", async () => {
    mockValidate.mockResolvedValue({ valid: false, user: null });
    expect((await GET(request())).status).toBe(401);
  });

  it("says the figures are not available instead of inventing them", async () => {
    mockValidate.mockResolvedValue({
      valid: true,
      user: { id: "user-1", email: "user@example.com" },
    });
    mockResolveRole.mockResolvedValue("user");

    const res = await GET(request());
    const body = await res.json();

    expect(res.status).toBe(501);
    expect(Object.keys(body).sort()).toEqual(["error", "success"]);
    expect(body.success).toBe(false);
  });
});
