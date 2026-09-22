/**
 * Tests for /api/credit-builder/identity-theft/accounts
 *
 * The page shipped fetching this route before it existed and read the 404 as
 * an empty list, so a victim of identity theft who had filed several accounts
 * saw the same screen as someone who had filed none.
 *
 * ADR-0013 keeps only the last four digits. The masking assertions here are
 * the guard on that: a full account number on an account the user is DISPUTING
 * is data the product has no use for and every reason not to hold.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

const mockEq = jest.fn();
const mockOrder = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          mockEq(...args);
          return { order: mockOrder };
        },
      }),
    }),
  }),
}));

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = { id: "user-123", email: "test@example.com", role: "premium" };

function row(over: Record<string, unknown> = {}) {
  return {
    id: "fa-1",
    type: "credit_card",
    creditor: "Unknown Issuer",
    account_mask: "4821",
    date_opened: "2026-04-02",
    amount_owed: "1250.00",
    status: "disputed",
    reported_to: ["experian", "ftc"],
    dispute_date: "2026-04-10",
    resolution_date: null,
    notes: "Opened without my knowledge",
    ...over,
  };
}

function request() {
  const url = "http://localhost:3000/api/credit-builder/identity-theft/accounts";
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("GET /api/credit-builder/identity-theft/accounts", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    mockOrder.mockResolvedValue({ data: [], error: null });
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated request", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      expect((await GET(request())).status).toBe(401);
    });
  });

  it("scopes the read to the caller", async () => {
    await GET(request());

    expect(mockEq).toHaveBeenCalledWith("user_id", mockUser.id);
  });

  it("returns an empty list when nothing has been reported", async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect((await response.json()).accounts).toEqual([]);
  });

  it("maps a reported account to the shape the page renders", async () => {
    mockOrder.mockResolvedValue({ data: [row()], error: null });

    const account = (await (await GET(request())).json()).accounts[0];

    expect(account).toMatchObject({
      id: "fa-1",
      type: "credit_card",
      creditor: "Unknown Issuer",
      status: "disputed",
      reportedTo: ["experian", "ftc"],
      notes: "Opened without my knowledge",
    });
  });

  it("sends only the masked last four, never a full number", async () => {
    mockOrder.mockResolvedValue({ data: [row()], error: null });

    const body = await (await GET(request())).json();

    expect(body.accounts[0].accountNumber).toBe("••••4821");
    expect(JSON.stringify(body)).not.toMatch(/\d{5,}/);
  });

  it("sends an empty string when no mask was stored", async () => {
    mockOrder.mockResolvedValue({
      data: [row({ account_mask: null })],
      error: null,
    });

    expect((await (await GET(request())).json()).accounts[0].accountNumber).toBe("");
  });

  it("converts a numeric amount that PostgREST sent as a string", async () => {
    mockOrder.mockResolvedValue({ data: [row()], error: null });

    expect((await (await GET(request())).json()).accounts[0].amountOwed).toBe(1250);
  });

  it("leaves an unknown amount absent rather than calling it zero", async () => {
    mockOrder.mockResolvedValue({
      data: [row({ amount_owed: null })],
      error: null,
    });

    expect(
      (await (await GET(request())).json()).accounts[0].amountOwed,
    ).toBeUndefined();
  });

  it("defaults reportedTo to an empty list, not null", async () => {
    mockOrder.mockResolvedValue({
      data: [row({ reported_to: null })],
      error: null,
    });

    expect((await (await GET(request())).json()).accounts[0].reportedTo).toEqual([]);
  });

  it("leaves an unparseable amount absent rather than rendering NaN", async () => {
    mockOrder.mockResolvedValue({
      data: [row({ amount_owed: "not-a-number" })],
      error: null,
    });

    expect(
      (await (await GET(request())).json()).accounts[0].amountOwed,
    ).toBeUndefined();
  });

  it("leaves absent dates absent and empty notes empty", async () => {
    mockOrder.mockResolvedValue({
      data: [
        row({
          date_opened: null,
          dispute_date: null,
          resolution_date: null,
          notes: null,
        }),
      ],
      error: null,
    });

    const account = (await (await GET(request())).json()).accounts[0];

    expect(account.dateOpened).toBeUndefined();
    expect(account.disputeDate).toBeUndefined();
    expect(account.resolutionDate).toBeUndefined();
    expect(account.notes).toBe("");
  });

  it("carries a resolution date once the dispute closes", async () => {
    mockOrder.mockResolvedValue({
      data: [row({ status: "resolved", resolution_date: "2026-06-01" })],
      error: null,
    });

    const account = (await (await GET(request())).json()).accounts[0];

    expect(account.status).toBe("resolved");
    expect(account.resolutionDate).toBe("2026-06-01");
  });

  it("fails loudly rather than telling a victim their filings are gone", async () => {
    mockOrder.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    expect((await GET(request())).status).toBe(500);
  });
});
