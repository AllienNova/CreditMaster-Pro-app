/**
 * @jest-environment node
 *
 * R-PLD-02a (G-009): when a Plaid SDK call throws, the route logs Plaid's error
 * identifiers and nothing from the AxiosError's config or request, which carry
 * PLAID-SECRET and the access token.
 */
import { NextRequest } from "next/server";

const mockMaybeSingle = jest.fn();
jest.mock("@/lib/supabase/service-role", () => {
  const chain = { select: () => chain, eq: () => chain, maybeSingle: () => mockMaybeSingle() };
  return { getServiceRoleClient: () => ({ from: () => chain }) };
});
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({ resolveRoleFromDb: jest.fn().mockResolvedValue("premium") }));
jest.mock("@/lib/auth/rbac");
jest.mock("@/lib/financial/plaid-service");
jest.mock("@/lib/financial/plaid-income-service");
jest.mock("@/lib/financial/plaid-enrich-service");

import { GET as incomeGET, POST as incomePOST } from "../plaid/income/route";
import { POST as enrichPOST } from "../plaid/enrich/route";
import { POST as syncPOST } from "../accounts/[accountId]/sync/route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";
import { plaidService } from "@/lib/financial/plaid-service";
import { plaidIncomeService } from "@/lib/financial/plaid-income-service";
import { plaidEnrichService } from "@/lib/financial/plaid-enrich-service";

const SECRET = "plaid-secret-value-123";
const TOKEN = "access-sandbox-token-456";

function sdkError(): Error {
  return Object.assign(new Error("Request failed with status code 400"), {
    name: "AxiosError",
    config: { headers: { "PLAID-SECRET": SECRET }, data: JSON.stringify({ access_token: TOKEN }) },
    response: { status: 400, data: { error_code: "ITEM_LOGIN_REQUIRED", error_type: "ITEM_ERROR", request_id: "req-9" } },
  });
}

function request(path: string, method: "GET" | "POST", body?: unknown): NextRequest {
  const url = `http://localhost:3000${path}`;
  return {
    url,
    method,
    headers: new Headers(),
    nextUrl: new URL(url),
    json: jest.fn().mockResolvedValue(body ?? {}),
  } as unknown as NextRequest;
}

async function loggedDuring(call: () => Response | Promise<Response>): Promise<{ status: number; logged: string }> {
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  const res = await call();
  const logged = JSON.stringify(spy.mock.calls);
  spy.mockRestore();
  return { status: res.status, logged };
}

function expectSanitized(logged: string): void {
  expect(logged).toContain("ITEM_LOGIN_REQUIRED");
  expect(logged).not.toContain(SECRET);
  expect(logged).not.toContain(TOKEN);
  expect(logged).not.toMatch(/PLAID-SECRET|access_token/);
}

describe("R-PLD-02a Plaid error logging", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: { id: "user-a", email: "a@example.com", role: "premium" },
    });
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (plaidService.getAccounts as jest.Mock).mockResolvedValue([{ itemId: "item-1", userId: "user-a" }]);
  });

  it("income GET logs only Plaid's identifiers", async () => {
    (plaidIncomeService.getPaystubs as jest.Mock).mockRejectedValue(sdkError());
    const { status, logged } = await loggedDuring(() =>
      incomeGET(request("/api/financial/plaid/income?type=paystubs", "GET")));
    expect(status).toBe(500);
    expectSanitized(logged);
  });

  it("income POST logs only Plaid's identifiers", async () => {
    (plaidIncomeService.refreshBankIncome as jest.Mock).mockRejectedValue(sdkError());
    const { status, logged } = await loggedDuring(() =>
      incomePOST(request("/api/financial/plaid/income", "POST", { action: "refresh", user_token: "user-token-1" })));
    expect(status).toBe(500);
    expectSanitized(logged);
  });

  it("enrich logs only Plaid's identifiers", async () => {
    (plaidEnrichService.enrichTransactions as jest.Mock).mockRejectedValue(sdkError());
    const transactions = [{ id: "t1", description: "COFFEE", amount: 4.5, direction: "OUTFLOW", iso_currency_code: "USD" }];
    const { status, logged } = await loggedDuring(() =>
      enrichPOST(request("/api/financial/plaid/enrich", "POST", { transactions })));
    expect(status).toBe(500);
    expectSanitized(logged);
  });

  it("account sync logs only Plaid's identifiers", async () => {
    mockMaybeSingle.mockResolvedValue({ data: { item_id: "item-1", provider: "plaid" }, error: null });
    (plaidService.syncAccounts as jest.Mock).mockRejectedValue(sdkError());
    const { status, logged } = await loggedDuring(() =>
      syncPOST(request("/api/financial/accounts/acc-1/sync", "POST")));
    expect(status).toBe(502);
    expectSanitized(logged);
  });
});
