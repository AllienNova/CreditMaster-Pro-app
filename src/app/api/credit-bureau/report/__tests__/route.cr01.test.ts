/**
 * @jest-environment node
 *
 * R-CR-01 (G-008, G-040): /api/credit-bureau/report is 404 while
 * credit_bureau_pull is off, 403 without a written instruction, and records
 * the instruction only when the user sends one.
 */
const mockFlag = jest.fn();
const mockGetCreditReport = jest.fn();
const mockGetAll = jest.fn();
const mockRecord = jest.fn();

jest.mock("@/lib/auth/api-guard", () => ({
  withPermission: (_p: string, handler: (req: unknown, user: unknown) => unknown) => (req: unknown) =>
    handler(req, { id: "user-1", email: "user@example.com" }),
}));
jest.mock("@/lib/flags", () => ({ isFlagEnabledFailClosed: (...a: unknown[]) => mockFlag(...a) }));
jest.mock("@/lib/credit-bureau/credit-bureau-service", () => ({
  CreditBureauService: {
    getCreditReport: (...a: unknown[]) => mockGetCreditReport(...a),
    getAllCreditReports: (...a: unknown[]) => mockGetAll(...a),
  },
}));
jest.mock("@/lib/credit-bureau/pull-consent", () => ({ recordPullInstruction: (...a: unknown[]) => mockRecord(...a) }));

import { NextRequest } from "next/server";
import { GET, POST } from "../route";

const URL_BASE = "http://localhost:3000/api/credit-bureau/report";
const get = (query = "") => GET(new NextRequest(`${URL_BASE}${query}`));
// NextRequest drops a string body under this jest setup (json() reads {}),
// so POST uses the request stub the other route tests use.
const post = (body: unknown) =>
  POST({
    url: URL_BASE,
    method: "POST",
    headers: new Headers({ "content-type": "application/json", "user-agent": "jest-UA" }),
    json: async () => body,
  } as unknown as NextRequest);
const refused = (refusal: string) => ({ success: false, refusal, error: refusal, bureau: "experian", timestamp: "t" });

describe("credit-bureau/report R-CR-01", () => {
  beforeEach(() => {
    mockFlag.mockResolvedValue(true);
    mockRecord.mockResolvedValue(undefined);
  });

  it.each([
    ["GET", () => get("?bureau=experian")],
    ["POST", () => post({ bureau: "experian", writtenInstruction: true })],
  ])("%s is 404 while credit_bureau_pull is off, and records nothing", async (_m, call) => {
    mockFlag.mockResolvedValue(false);
    const res = await call();
    expect(res.status).toBe(404);
    expect(mockFlag).toHaveBeenCalledWith("credit_bureau_pull");
    expect(mockRecord).not.toHaveBeenCalled();
    expect(mockGetCreditReport).not.toHaveBeenCalled();
  });

  it("POST without a written instruction is 403 and records none", async () => {
    mockGetCreditReport.mockResolvedValue(refused("consent_required"));
    const res = await post({ bureau: "equifax", reportType: "monitoring" });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "consent_required" });
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("POST with a written instruction records it before the pull", async () => {
    mockGetCreditReport.mockResolvedValue({ success: true, bureau: "equifax", timestamp: "t" });
    const res = await post({ bureau: "equifax", reportType: "score_only", writtenInstruction: true });
    expect(res.status).toBe(200);
    expect(mockRecord).toHaveBeenCalledWith({ userId: "user-1", bureau: "equifax", reportType: "score_only", userAgent: "jest-UA" });
    expect(mockRecord.mock.invocationCallOrder[0]).toBeLessThan(mockGetCreditReport.mock.invocationCallOrder[0]);
    expect(mockGetCreditReport).toHaveBeenCalledWith("user-1", "equifax", "score_only");
  });

  it("POST fails without pulling when the instruction cannot be stored", async () => {
    mockRecord.mockRejectedValue(new Error("credit_pull_consents insert failed: denied"));
    const res = await post({ bureau: "equifax", writtenInstruction: true });
    expect(res.status).toBe(500);
    expect(mockGetCreditReport).not.toHaveBeenCalled();
  });

  it.each([
    [{ bureau: "acme" }],
    [{ bureau: "experian", reportType: "everything" }],
    [{ bureau: "experian", writtenInstruction: "yes" }],
  ])("POST rejects %j with 400", async (body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(mockGetCreditReport).not.toHaveBeenCalled();
  });

  it("POST with a body that is not JSON is 400", async () => {
    const res = await POST({
      url: URL_BASE,
      method: "POST",
      headers: new Headers(),
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    } as unknown as NextRequest);
    expect(res.status).toBe(400);
  });

  it("GET reports a service failure as 500 with its message", async () => {
    mockGetCreditReport.mockRejectedValue("bureau socket closed");
    const res = await get("?bureau=experian");
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: "Failed to retrieve credit report" });
  });

  it("GET rejects an unknown bureau with 400", async () => {
    expect((await get("?bureau=acme")).status).toBe(400);
  });

  it("GET for one bureau is 403 without an instruction", async () => {
    mockGetCreditReport.mockResolvedValue(refused("consent_required"));
    expect((await get("?bureau=transunion&type=full")).status).toBe(403);
    expect(mockGetCreditReport).toHaveBeenCalledWith("user-1", "transunion", "full");
  });

  it("GET for one bureau returns the report when the pull succeeds", async () => {
    mockGetCreditReport.mockResolvedValue({ success: true, bureau: "transunion", timestamp: "t" });
    expect((await get("?bureau=transunion")).status).toBe(200);
  });

  it("GET for all bureaus is 403 when every pull lacks an instruction", async () => {
    mockGetAll.mockResolvedValue({ experian: refused("consent_required"), equifax: refused("consent_required"), transunion: refused("consent_required") });
    expect((await get()).status).toBe(403);
  });

  it("GET for all bureaus returns the mix when one pull went through", async () => {
    mockGetAll.mockResolvedValue({
      experian: { success: true, bureau: "experian", timestamp: "t" },
      equifax: refused("consent_required"),
    });
    const res = await get();
    expect(res.status).toBe(200);
  });
});
