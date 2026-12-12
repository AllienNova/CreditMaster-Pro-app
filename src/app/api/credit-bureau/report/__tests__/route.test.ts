/**
 * @jest-environment node
 *
 * Negative-auth coverage for /api/credit-bureau/report (TASK-AUTH-03c).
 * GET and POST are wrapped in withPermission("credit:read"). The base `user`
 * role holds credit:read, so the meaningful negative case is the 401 anon path.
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
// The R-CR-01 flag is on here so these tests stay about the auth gate; the
// flag-off and consent cases live in route.cr01.test.ts.
jest.mock("@/lib/flags", () => ({ isFlagEnabledFailClosed: () => Promise.resolve(true) }));
jest.mock("@/lib/credit-bureau/credit-bureau-service", () => ({
  CreditBureauService: {
    getCreditReport: jest.fn().mockResolvedValue({ success: true }),
    getAllCreditReports: jest.fn().mockResolvedValue([]),
  },
}));

import { GET, POST } from "../route";
import { CreditBureauService } from "@/lib/credit-bureau/credit-bureau-service";
import { NextRequest } from "next/server";

function makeGet(): NextRequest {
  return new NextRequest("http://localhost:3000/api/credit-bureau/report");
}
function makePost(): NextRequest {
  return new NextRequest("http://localhost:3000/api/credit-bureau/report", {
    method: "POST",
    body: JSON.stringify({}),
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Credit Bureau Report API – /api/credit-bureau/report", () => {
  describe("negative-auth", () => {
    it("GET returns 401 when the request is not authenticated", async () => {
      mockValidate.mockResolvedValue({ valid: false, user: null });
      const res = await GET(makeGet());
      expect(res.status).toBe(401);
    });

    it("POST returns 401 when the request is not authenticated", async () => {
      mockValidate.mockResolvedValue({ valid: false, user: null });
      const res = await POST(makePost());
      expect(res.status).toBe(401);
    });

    it("GET admits an authenticated user past the credit:read gate", async () => {
      mockValidate.mockResolvedValue({
        valid: true,
        user: { id: "user-1", email: "user@example.com" },
      });
      mockResolveRole.mockResolvedValue("user");
      // The service answers every bureau; an empty map is a valid answer.
      (CreditBureauService.getAllCreditReports as jest.Mock).mockResolvedValue({});
      const res = await GET(makeGet());
      expect(res.status).toBe(200);
    });

    it("POST admits an authenticated user past the credit:read gate", async () => {
      mockValidate.mockResolvedValue({
        valid: true,
        user: { id: "user-1", email: "user@example.com" },
      });
      mockResolveRole.mockResolvedValue("user");
      // Missing bureau -> 400, proving the request passed auth + perms.
      const res = await POST(makePost());
      expect(res.status).toBe(400);
    });
  });
});
