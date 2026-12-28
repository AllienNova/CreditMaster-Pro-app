/**
 * mapWebGoodwillLetter — web -> mobile goodwill-letter adapter (PARITY-P2).
 *
 * The real web route (GET /api/credit-repair/goodwill, withAuth) returns letters
 * shaped by src/lib/credit-repair/db/goodwill-db-service.ts: `creditorName` plus a
 * five-value status lifecycle (draft | sent | response_received | approved |
 * denied). The mobile screen speaks `creditor` and the same five statuses, plus
 * "unknown". These tests pin the field map, that a denial stays a denial, that a
 * status this build does not know is never shown as a draft, and that
 * getGoodwillLetters never fabricates on failure.
 */

// Stub the module's side-effecting client import so creditRepair.ts loads in
// isolation, while still driving api.get for the getGoodwillLetters wrapper tests.
const mockApiGet = jest.fn();
const mockApiPost = jest.fn();
jest.mock("../client", () => ({
  api: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
  },
}));

import {
  mapWebGoodwillLetter,
  creditRepairApi,
  localCalendarDate,
  type WebGoodwillLetter,
} from "../creditRepair";

beforeEach(() => {
  jest.clearAllMocks();
});

const base: WebGoodwillLetter = {
  id: "g1",
  createdAt: "2026-01-10T00:00:00.000Z",
};

describe("mapWebGoodwillLetter", () => {
  it("maps web creditorName -> creditor and preserves id + createdAt", () => {
    const m = mapWebGoodwillLetter({
      ...base,
      creditorName: "Capital One",
      status: "sent",
    });
    expect(m.id).toBe("g1");
    expect(m.creditor).toBe("Capital One");
    expect(m.createdAt).toBe("2026-01-10T00:00:00.000Z");
    expect(m.status).toBe("sent");
  });

  it("keeps every status the server records", () => {
    const s = (status?: string) =>
      mapWebGoodwillLetter({ ...base, status }).status;
    expect(s("draft")).toBe("draft");
    expect(s("sent")).toBe("sent");
    expect(s("response_received")).toBe("response_received");
    expect(s("approved")).toBe("approved");
  });

  it("keeps a denial as a denial", () => {
    expect(mapWebGoodwillLetter({ ...base, status: "denied" }).status).toBe(
      "denied",
    );
  });

  it("reports an unrecognised or missing status as unknown, never as a draft", () => {
    expect(
      mapWebGoodwillLetter({ ...base, status: "brand_new_status" }).status,
    ).toBe("unknown");
    expect(mapWebGoodwillLetter({ ...base, status: undefined }).status).toBe(
      "unknown",
    );
    expect(mapWebGoodwillLetter({ ...base }).status).toBe("unknown");
  });

  it("degrades inherited object keys (__proto__, constructor) to unknown, not a truthy prototype value", () => {
    expect(
      mapWebGoodwillLetter({ ...base, status: "__proto__" }).status,
    ).toBe("unknown");
    expect(
      mapWebGoodwillLetter({ ...base, status: "constructor" }).status,
    ).toBe("unknown");
    expect(
      mapWebGoodwillLetter({ ...base, status: "hasOwnProperty" }).status,
    ).toBe("unknown");
  });

  it("defaults an absent creditorName to an empty string rather than a made-up name", () => {
    expect(mapWebGoodwillLetter({ ...base }).creditor).toBe("");
    expect(
      mapWebGoodwillLetter({ ...base, creditorName: "Chase" }).creditor,
    ).toBe("Chase");
  });
});

describe("creditRepairApi.getGoodwillLetters", () => {
  it("adapts the web letters array onto the mobile GoodwillLetter shape", async () => {
    mockApiGet.mockResolvedValue({
      success: true,
      data: {
        letters: [
          {
            id: "g1",
            creditorName: "Wells Fargo",
            status: "approved",
            createdAt: "2026-01-10T00:00:00.000Z",
          },
          {
            id: "g2",
            creditorName: "Discover",
            status: "denied",
            createdAt: "2026-02-01T00:00:00.000Z",
          },
        ],
        stats: { total: 2 },
        pagination: { limit: 50, offset: 0, total: 2 },
      },
    });

    const res = await creditRepairApi.getGoodwillLetters();

    expect(mockApiGet).toHaveBeenCalledWith("/credit-repair/goodwill");
    expect(res.success).toBe(true);
    expect(res.data?.letters).toEqual([
      {
        id: "g1",
        creditor: "Wells Fargo",
        status: "approved",
        createdAt: "2026-01-10T00:00:00.000Z",
      },
      {
        id: "g2",
        creditor: "Discover",
        status: "denied",
        createdAt: "2026-02-01T00:00:00.000Z",
      },
    ]);
  });

  it("returns an empty list when the payload letters are not an array", async () => {
    mockApiGet.mockResolvedValue({ success: true, data: { stats: {} } });
    const res = await creditRepairApi.getGoodwillLetters();
    expect(res.success).toBe(true);
    expect(res.data?.letters).toEqual([]);
  });

  it("passes a failed request through without fabricating data", async () => {
    mockApiGet.mockResolvedValue({
      success: false,
      error: { code: "HTTP_401", message: "Unauthorized" },
    });

    const res = await creditRepairApi.getGoodwillLetters();

    expect(res.success).toBe(false);
    expect(res.data).toBeUndefined();
    expect(res.error?.message).toBe("Unauthorized");
  });
});

describe("creditRepairApi.createGoodwillLetter", () => {
  const request = {
    creditorName: "Discover",
    accountNumber: "1234",
    latePaymentDate: "2026-01-05",
    reason: "illness",
  };

  it("posts the letter once, dated on the device's own day, and never queues it", async () => {
    mockApiPost.mockResolvedValue({
      success: true,
      data: {
        ...base,
        creditorName: "Discover",
        status: "draft",
        letterContent: "Dear Discover",
      },
    });

    const res = await creditRepairApi.createGoodwillLetter(request);

    expect(mockApiPost).toHaveBeenCalledWith(
      "/credit-repair/goodwill",
      { ...request, letterDate: localCalendarDate(new Date()) },
      { offlineSupport: false, retryCount: 0 },
    );
    expect(res.data).toMatchObject({
      status: "draft",
      letterContent: "Dear Discover",
    });
  });

  it("passes a refusal through", async () => {
    const error = { code: "HTTP_422", message: "Profile incomplete" };
    mockApiPost.mockResolvedValue({ success: false, error });
    expect(await creditRepairApi.createGoodwillLetter(request)).toEqual({
      success: false,
      error,
    });
  });
});

describe("localCalendarDate", () => {
  it("uses the local day with padded parts", () => {
    expect(localCalendarDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
