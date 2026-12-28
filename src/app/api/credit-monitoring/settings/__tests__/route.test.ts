/**
 * @jest-environment node
 *
 * Negative-auth coverage for /api/credit-monitoring/settings (TASK-AUTH-03c).
 * GET is wrapped in withPermission("credit:read"), PUT in
 * withPermission("credit:update_settings"). The base `user` role holds both,
 * so the meaningful negative case is the 401 anon path.
 */

const mockValidate = jest.fn();
const mockResolveRole = jest.fn();
const mockGetSettings = jest.fn();
const mockUpdateSettings = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) => mockValidate(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRole(...args),
}));
jest.mock("@/lib/credit-monitoring/credit-monitoring-service", () => ({
  creditMonitoringService: {
    getMonitoringSettings: (...args: unknown[]) => mockGetSettings(...args),
    updateMonitoringSettings: (...args: unknown[]) =>
      mockUpdateSettings(...args),
  },
}));

import { GET, PUT } from "../route";
import { NextRequest } from "next/server";

function makeGet(): NextRequest {
  return new NextRequest(
    "http://localhost:3000/api/credit-monitoring/settings",
  );
}
function makePut(
  body: unknown = { experianEnabled: false },
): NextRequest {
  // The NextRequest this environment provides parses every body to {}.
  const url = "http://localhost:3000/api/credit-monitoring/settings";
  return {
    url,
    method: "PUT",
    headers: new Headers({ "content-type": "application/json" }),
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Credit Monitoring Settings API – /api/credit-monitoring/settings", () => {
  describe("negative-auth", () => {
    it("GET returns 401 when the request is not authenticated", async () => {
      mockValidate.mockResolvedValue({ valid: false, user: null });
      const res = await GET(makeGet());
      expect(res.status).toBe(401);
    });

    it("PUT returns 401 when the request is not authenticated", async () => {
      mockValidate.mockResolvedValue({ valid: false, user: null });
      const res = await PUT(makePut());
      expect(res.status).toBe(401);
    });

    it("GET admits an authenticated user past the credit:read gate", async () => {
      mockValidate.mockResolvedValue({
        valid: true,
        user: { id: "user-1", email: "user@example.com" },
      });
      mockResolveRole.mockResolvedValue("user");
      mockGetSettings.mockResolvedValue({});
      const res = await GET(makeGet());
      expect(res.status).toBe(200);
    });

    it("PUT admits an authenticated user past the credit:update_settings gate", async () => {
      mockValidate.mockResolvedValue({
        valid: true,
        user: { id: "user-1", email: "user@example.com" },
      });
      mockResolveRole.mockResolvedValue("user");
      mockUpdateSettings.mockResolvedValue(true);
      const res = await PUT(makePut());
      expect(res.status).toBe(200);
    });
  });

  describe("GET failure", () => {
    it("answers 500 when the settings cannot be read", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      mockValidate.mockResolvedValue({
        valid: true,
        user: { id: "user-1", email: "user@example.com" },
      });
      mockResolveRole.mockResolvedValue("user");
      mockGetSettings.mockRejectedValue(new Error("down"));
      expect((await GET(makeGet())).status).toBe(500);
    });
  });

  it("PUT refuses a body that is not JSON", async () => {
    mockValidate.mockResolvedValue({
      valid: true,
      user: { id: "user-1", email: "user@example.com" },
    });
    mockResolveRole.mockResolvedValue("user");
    const request = makePut();
    Object.assign(request, {
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    });
    expect((await PUT(request)).status).toBe(400);
    expect(mockUpdateSettings).not.toHaveBeenCalled();
  });

  describe("PUT validation", () => {
    beforeEach(() => {
      mockValidate.mockResolvedValue({
        valid: true,
        user: { id: "user-1", email: "user@example.com" },
      });
      mockResolveRole.mockResolvedValue("user");
      mockUpdateSettings.mockResolvedValue(true);
    });

    it("saves only the fields it knows, for the signed-in user", async () => {
      const res = await PUT(
        makePut({ scoreChangeThreshold: 5, userId: "someone-else" }),
      );
      expect(res.status).toBe(200);
      expect(mockUpdateSettings).toHaveBeenCalledWith("user-1", {
        scoreChangeThreshold: 5,
      });
    });

    it.each([
      ["nothing it knows", { emailAlerts: true }],
      ["a threshold of zero", { scoreChangeThreshold: 0 }],
      ["half of the alert preferences", { alertPreferences: { inquiries: true } }],
      ["a string for a switch", { experianEnabled: "yes" }],
      ["no object", null],
    ])("refuses %s", async (_name, body) => {
      const res = await PUT(makePut(body));
      expect(res.status).toBe(400);
      expect(mockUpdateSettings).not.toHaveBeenCalled();
    });
  });
});
