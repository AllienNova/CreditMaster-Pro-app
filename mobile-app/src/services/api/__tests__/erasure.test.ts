/**
 * Account deletion and data export, at the level of the requests they send,
 * and how a deletion answer is read.
 *
 * A deletion was retried after a lost answer (and met the 401 of the account
 * it had just erased), and every failure was reported as "Nothing was
 * removed", including an erasure that removed all the data and kept only the
 * sign-in.
 */

import api from "../client";
import { erasureOutcome, settingsApi, userProfileApi } from "../user";
import type { ApiResponse } from "../types";

jest.mock("../client", () => {
  const mockClient = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: mockClient, api: mockClient };
});
jest.mock("../../offline-sync", () => ({ offlineSyncService: {} }));

const client = api as unknown as Record<"get" | "post", jest.Mock>;

const failure = (code: string, details?: Record<string, unknown>): ApiResponse<unknown> => ({
  success: false,
  error: { code, message: "x", details },
});

describe("deletion and export requests", () => {
  it("sends a deletion once, now: never queued, never retried", async () => {
    client.post.mockResolvedValue({ success: true, data: { success: true } });

    await userProfileApi.deleteAccount("DELETE");

    expect(client.post).toHaveBeenCalledWith(
      "/privacy/delete",
      { confirm: "DELETE" },
      { offlineSupport: false, retryCount: 0 },
    );
  });

  it("asks for the JSON export", async () => {
    client.get.mockResolvedValue({ success: true, data: {} });

    await settingsApi.exportData("json");

    expect(client.get).toHaveBeenCalledWith("/privacy/export?format=json");
  });
});

describe("erasureOutcome", () => {
  it("is deleted only for a successful answer", () => {
    expect(erasureOutcome({ success: true, data: { success: true } })).toBe("deleted");
  });

  it.each([
    ["a malformed request", failure("HTTP_400")],
    ["a forbidden request", failure("HTTP_403")],
    ["the hourly limit", failure("HTTP_429")],
    ["a cascade that rolled back", failure("HTTP_500", { status: "failed" })],
  ])("is refused, nothing removed, for %s", (_why, res) => {
    expect(erasureOutcome(res)).toBe("refused");
  });

  it("is partial when the data is erased and the sign-in is not", () => {
    expect(erasureOutcome(failure("HTTP_500", { status: "partial" }))).toBe("partial");
  });

  it.each([
    ["a 401, which a deleted account also answers", failure("HTTP_401")],
    ["a lost answer", failure("NETWORK_ERROR")],
    ["a timeout", failure("TIMEOUT")],
    ["a gateway error", failure("HTTP_503")],
    ["a gateway error, whatever its body says", failure("HTTP_502", { status: "failed" })],
    ["an unknown outcome", failure("HTTP_500", { status: "unknown" })],
    ["a 500 with nothing to read", failure("HTTP_500")],
    ["a failure without an error", { success: false }],
  ])("is unconfirmed after %s", (_why, res) => {
    expect(erasureOutcome(res as ApiResponse<unknown>)).toBe("unconfirmed");
  });
});
