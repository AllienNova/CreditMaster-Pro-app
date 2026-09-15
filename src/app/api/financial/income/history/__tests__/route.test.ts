import { NextRequest } from "next/server";

jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: jest.fn().mockResolvedValue("premium"),
}));
jest.mock("@/lib/auth/rbac");
jest.mock("@/lib/financial/income-history-service");

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";
import { getIncomeHistory } from "@/lib/financial/income-history-service";

const user = { id: "owner-123", email: "owner@example.com", role: "premium" };
const data = { totalCents: 10050, sources: [], months: [] };
const request = (query = "") => {
  const url = `http://localhost/api/financial/income/history${query}`;
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
};

beforeEach(() => {
  jest.clearAllMocks();
  (rbac.hasPermission as jest.Mock).mockReturnValue(true);
  (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
    valid: true,
    user,
  });
  (getIncomeHistory as jest.Mock).mockResolvedValue(data);
});

describe("GET /api/financial/income/history", () => {
  it("requires authentication before reading transactions", async () => {
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: false,
      user: null,
    });
    expect((await GET(request())).status).toBe(401);
    expect(getIncomeHistory).not.toHaveBeenCalled();
  });

  it("requires financial read permission", async () => {
    (rbac.hasPermission as jest.Mock).mockReturnValue(false);
    expect((await GET(request())).status).toBe(403);
    expect(getIncomeHistory).not.toHaveBeenCalled();
  });

  it("defaults to six complete months and disables shared caching", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ success: true, data });
    expect(getIncomeHistory).toHaveBeenCalledWith(user.id, "6");
  });

  it.each(["3", "6", "12"])("accepts a %s month window", async (months) => {
    expect((await GET(request(`?months=${months}`))).status).toBe(200);
    expect(getIncomeHistory).toHaveBeenCalledWith(user.id, months);
  });

  it.each(["", "0", "2", "4", "13", "3.0", "03", "NaN", "-3"])(
    "rejects invalid months %j",
    async (months) => {
      expect((await GET(request(`?months=${months}`))).status).toBe(400);
      expect(getIncomeHistory).not.toHaveBeenCalled();
    },
  );

  it("ignores an attacker supplied owner id", async () => {
    expect(
      (await GET(request("?months=3&userId=another-user&user_id=another-user")))
        .status,
    ).toBe(200);
    expect(getIncomeHistory).toHaveBeenCalledWith(user.id, "3");
  });

  it("reports database failure without exposing database details", async () => {
    (getIncomeHistory as jest.Mock).mockRejectedValue(
      new Error("secret connection details"),
    );
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Unable to load income history",
    });
  });
});
