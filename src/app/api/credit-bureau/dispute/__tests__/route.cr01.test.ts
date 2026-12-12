/**
 * @jest-environment node
 *
 * R-CR-01 / CR-07: dispute submission to a bureau is 404 while
 * credit_bureau_submit is off, and the bureau is never contacted.
 */
const mockFlag = jest.fn();
const mockSubmit = jest.fn();

jest.mock("@/lib/auth/api-guard", () => ({
  withPermission: (_p: string, handler: (req: unknown, user: unknown) => unknown) => (req: unknown) =>
    handler(req, { id: "user-1", email: "user@example.com" }),
}));
jest.mock("@/lib/flags", () => ({ isFlagEnabledFailClosed: (...a: unknown[]) => mockFlag(...a) }));
jest.mock("@/lib/credit-bureau/credit-bureau-service", () => ({
  CreditBureauService: { submitDispute: (...a: unknown[]) => mockSubmit(...a) },
}));

import { NextRequest } from "next/server";
import { POST } from "../route";

// NextRequest drops a string body under this jest setup; use a request stub.
const post = () =>
  POST({
    url: "http://localhost:3000/api/credit-bureau/dispute",
    method: "POST",
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => ({ bureau: "experian", creditItemId: "item-1", disputeReason: "not_mine" }),
  } as unknown as NextRequest);

describe("credit-bureau/dispute R-CR-01", () => {
  it("is 404 while credit_bureau_submit is off", async () => {
    mockFlag.mockResolvedValue(false);
    const res = await post();
    expect(res.status).toBe(404);
    expect(mockFlag).toHaveBeenCalledWith("credit_bureau_submit");
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it("passes a bureau's answer through when submission is on", async () => {
    mockFlag.mockResolvedValue(true);
    mockSubmit.mockResolvedValue({ success: true, persisted: true, bureau: "experian", timestamp: "t" });
    const res = await post();
    expect(res.status).toBe(200);
    expect(mockSubmit).toHaveBeenCalledWith("user-1", expect.objectContaining({ bureau: "experian", credit_item_id: "item-1" }));
  });

  it("maps a service refusal to 404", async () => {
    mockFlag.mockResolvedValue(true);
    mockSubmit.mockResolvedValue({ success: false, refusal: "submissions_disabled", persisted: false, bureau: "experian", timestamp: "t" });
    expect((await post()).status).toBe(404);
  });
});
