/**
 * @jest-environment node
 *
 * GET /api/tax/deductions/categories: the caller's own entries, with a limit
 * only when the law sets one for that year.
 */

import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const mockValidateFromHeaders = jest.fn();
const mockFetchTaxProfile = jest.fn();
const eqCalls: Array<[string, unknown]> = [];
let rowsResult: { data: unknown; error: unknown } = { data: [], error: null };

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...a: unknown[]) => mockValidateFromHeaders(...a),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: jest.fn(async () => "user"),
}));
jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(async () => ({})),
}));
jest.mock("@/lib/tax/tax-profile-repository", () => ({
  fetchTaxProfile: (...a: unknown[]) => mockFetchTaxProfile(...a),
}));

function chain() {
  const c: Record<string, unknown> = {};
  c.select = jest.fn(() => c);
  c.eq = jest.fn((col: string, val: unknown) => {
    eqCalls.push([col, val]);
    return c;
  });
  c.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(rowsResult).then(resolve);
  return c;
}

const mockFrom = jest.fn(() => chain());

jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: jest.fn(() => ({ from: mockFrom })),
}));

import { getServiceRoleClient } from "@/lib/supabase/service-role";

const CALLER = "user-ded-4";

function get(
  url = "http://localhost:3000/api/tax/deductions/categories?year=2026",
) {
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

beforeEach(() => {
  jest.clearAllMocks();
  eqCalls.length = 0;
  rowsResult = { data: [], error: null };
  (createClient as jest.Mock).mockResolvedValue({});
  mockFrom.mockImplementation(() => chain());
  (getServiceRoleClient as jest.Mock).mockReturnValue({ from: mockFrom });
  mockValidateFromHeaders.mockResolvedValue({
    valid: true,
    user: { id: CALLER, email: "u@example.com" },
  });
  mockFetchTaxProfile.mockResolvedValue({ filingStatus: "single" });
});

describe("GET /api/tax/deductions/categories", () => {
  async function limits(year: number) {
    const { GET } = await import("../route");
    const response = await GET(
      get(`http://localhost:3000/api/tax/deductions/categories?year=${year}`),
    );
    expect(response.status).toBe(200);
    const { data } = await response.json();
    return Object.fromEntries(
      data.categories.map((c: { id: string; maxDeductible?: number }) => [
        c.id,
        c.maxDeductible,
      ]),
    );
  }

  it("uses the limits for the year asked about", async () => {
    expect((await limits(2024)).state_local_tax).toBe(10000);
    const current = await limits(2026);
    expect(current.state_local_tax).toBe(40400);
    expect(current.student_loan_interest).toBe(2500);
    expect(current.charitable).toBeUndefined();
  });

  it("lists entries for an old year, with no limits", async () => {
    expect((await limits(2019)).state_local_tax).toBeUndefined();
    expect(mockFetchTaxProfile).not.toHaveBeenCalled();
    expect(eqCalls).toContainEqual(["user_id", CALLER]);
  });

  it("errors when the entries cannot be read", async () => {
    rowsResult = { data: null, error: { message: "connection reset" } };
    const { GET } = await import("../route");
    expect((await GET(get())).status).toBe(500);
  });
});
