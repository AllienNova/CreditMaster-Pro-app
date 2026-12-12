/**
 * Fynvita Disputes API Service Tests
 */

import { disputeApi, disputeLetterApi, disputeResourcesApi } from "../disputes";
import { api } from "../client";

// Mock the API client
jest.mock("../client", () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

describe("Dispute API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("getAll", () => {
    it("should fetch all disputes", async () => {
      const mockDisputes = { items: [], total: 0 };

      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: mockDisputes,
      });

      const result = await disputeApi.getAll();

      expect(api.get).toHaveBeenCalledWith("/disputes");
      expect(result.data).toEqual(mockDisputes);
    });

    it("should fetch disputes with filters", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: { items: [] },
      });

      await disputeApi.getAll({
        status: "pending",
        bureau: "experian",
        page: 1,
      });

      expect(api.get).toHaveBeenCalledWith(
        "/disputes?page=1&status=pending&bureau=experian",
      );
    });
  });

  // Every route that answers with one dispute sends the web shape
  // (disputeServiceDB.mapToDispute): `itemDescription` and `reason`, no
  // `updatedAt`. Passed through raw, the detail screen showed no creditor and
  // no reason, and a new dispute joined the list without either.
  const SERVER_DISPUTE = {
    id: "dispute-1",
    userId: "user-1",
    bureau: "equifax",
    status: "draft",
    itemType: "inquiries",
    itemDescription: "Capital One",
    reason: "A hard inquiry I did not authorize",
    letterContent: "THE LETTER",
    createdAt: "2026-10-24T10:00:00.000Z",
  };
  const MOBILE_DISPUTE = expect.objectContaining({
    id: "dispute-1",
    bureau: "equifax",
    status: "draft",
    creditorName: "Capital One",
    disputeReason: "A hard inquiry I did not authorize",
    letterContent: "THE LETTER",
  });
  const FAILED = { success: false, error: { code: "HTTP_500", message: "Failed" } };

  describe("getById", () => {
    it("reads one dispute in the mobile shape", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({ success: true, data: SERVER_DISPUTE });

      const result = await disputeApi.getById("dispute-1");

      expect(api.get).toHaveBeenCalledWith("/disputes/dispute-1");
      expect(result).toEqual({ success: true, data: MOBILE_DISPUTE });
      // The server sends no update time, and its creation time is not one.
      expect(result.data).not.toHaveProperty("updatedAt");
    });

    it("passes a failure through without a dispute", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce(FAILED);

      expect(await disputeApi.getById("dispute-1")).toEqual(FAILED);
    });
  });

  describe("create", () => {
    it("creates a dispute and answers it in the mobile shape", async () => {
      const newDispute = {
        bureau: "equifax" as const,
        itemType: "inquiries",
        creditorName: "Capital One",
        disputeReason: "A hard inquiry I did not authorize",
      };
      (api.post as jest.Mock).mockResolvedValueOnce({ success: true, data: SERVER_DISPUTE });

      const result = await disputeApi.create(newDispute);

      expect(api.post).toHaveBeenCalledWith("/disputes", newDispute);
      expect(result.data).toEqual(MOBILE_DISPUTE);
    });

    it("passes a failure through without a dispute", async () => {
      (api.post as jest.Mock).mockResolvedValueOnce(FAILED);

      expect(await disputeApi.create({ bureau: "experian", itemType: "x", creditorName: "x", disputeReason: "x" })).toEqual(FAILED);
    });
  });

  describe("update", () => {
    it("updates a dispute and answers it in the mobile shape", async () => {
      const updates = { status: "in_progress" as const };
      (api.patch as jest.Mock).mockResolvedValueOnce({ success: true, data: SERVER_DISPUTE });

      const result = await disputeApi.update("dispute-1", updates);

      expect(api.patch).toHaveBeenCalledWith("/disputes/dispute-1", updates);
      expect(result.data).toEqual(MOBILE_DISPUTE);
    });
  });

  describe("delete", () => {
    it("should delete dispute", async () => {
      (api.delete as jest.Mock).mockResolvedValueOnce({ success: true });

      await disputeApi.delete("dispute-1");

      expect(api.delete).toHaveBeenCalledWith("/disputes/dispute-1");
    });
  });

  describe.each([
    ["send", (id: string) => disputeApi.send(id)],
    ["markAsSent", (id: string) => disputeApi.markAsSent(id)],
  ])("%s", (_name, mark) => {
    it("marks the dispute as mailed and answers it in the mobile shape", async () => {
      (api.patch as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: { ...SERVER_DISPUTE, status: "sent", sentAt: "2026-10-25T09:00:00.000Z" },
      });

      const result = await mark("dispute-1");

      expect(api.patch).toHaveBeenCalledWith("/disputes/dispute-1/send", {
        sentDate: expect.any(String),
      });
      expect(result.data).toEqual(
        expect.objectContaining({ status: "sent", sentAt: "2026-10-25T09:00:00.000Z", creditorName: "Capital One" }),
      );
    });

    it("passes a failure through without a dispute", async () => {
      (api.patch as jest.Mock).mockResolvedValueOnce(FAILED);

      expect(await mark("dispute-1")).toEqual(FAILED);
    });
  });
});

// An id or filter comes from a route parameter a link can set, so it is
// encoded: it can name one resource and add no path or query of its own.
describe("paths built from ids and filters", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const method of [api.get, api.patch, api.delete] as jest.Mock[]) {
      method.mockResolvedValue({ success: false, error: { code: "HTTP_404", message: "Not found" } });
    }
  });

  it.each([
    ["getById", () => disputeApi.getById("a/../b"), api.get, "/disputes/a%2F..%2Fb"],
    ["update", () => disputeApi.update("a/b", { status: "sent" }), api.patch, "/disputes/a%2Fb"],
    ["delete", () => disputeApi.delete("a?b"), api.delete, "/disputes/a%3Fb"],
    ["markAsSent", () => disputeApi.markAsSent("a/b"), api.patch, "/disputes/a%2Fb/send"],
    ["send", () => disputeApi.send("a#b"), api.patch, "/disputes/a%23b/send"],
    ["saveLetter", () => disputeLetterApi.saveLetter("a/b", "THE LETTER"), api.patch, "/disputes/a%2Fb"],
    ["getTemplate", () => disputeResourcesApi.getTemplate("x?y=1"), api.get, "/disputes/templates/x%3Fy%3D1"],
    ["getStrategy", () => disputeResourcesApi.getStrategy("../x"), api.get, "/disputes/strategies/..%2Fx"],
    ["getTemplates", () => disputeResourcesApi.getTemplates("a&b=c"), api.get, "/disputes/templates?category=a%26b%3Dc"],
    ["getStrategies", () => disputeResourcesApi.getStrategies("a&b"), api.get, "/disputes/strategies?difficulty=a%26b"],
  ] as const)("%s encodes what it is given", async (_name, call, method, path) => {
    await call();

    expect((method as jest.Mock).mock.calls[0][0]).toBe(path);
  });
});

describe("Dispute Letter API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // Until 2026-10-24 this posted to /disputes/{id}/generate, a route that never
  // existed, and read `letter`, which no route answers. The letter is now asked
  // of POST /api/disputes/generate in AI mode (ADR-0019).
  describe("writeAiLetter", () => {
    const zone = process.env.TZ;
    beforeAll(() => {
      // West of UTC, where the user's evening is already tomorrow in UTC.
      process.env.TZ = "America/Los_Angeles";
    });
    afterAll(() => {
      process.env.TZ = zone;
    });
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 9, 23, 21, 30) });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it("asks for the letter from the dispute, dated the device's own day", async () => {
      (api.post as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: { disputeLetter: "THE SIGNED LETTER", mode: "ai" },
      });

      const result = await disputeLetterApi.writeAiLetter({
        bureau: "equifax",
        itemType: "Late Payment",
        itemDescription: "Chase Sapphire",
        reason: "I paid on time",
      });

      expect(api.post).toHaveBeenCalledWith(
        "/disputes/generate",
        {
          mode: "ai",
          bureau: "equifax",
          itemType: "Late Payment",
          itemDescription: "Chase Sapphire",
          reason: "I paid on time",
          letterDate: "2026-10-23",
        },
        // A letter costs credits: a queued or retried request could write and
        // charge for one nobody sees.
        { offlineSupport: false, retryCount: 0, timeout: 120000 },
      );
      expect(result.data?.disputeLetter).toBe("THE SIGNED LETTER");
    });

    it("pads the month and day of the date", async () => {
      jest.setSystemTime(new Date(2026, 0, 5, 9, 0));
      (api.post as jest.Mock).mockResolvedValueOnce({ success: true, data: {} });

      await disputeLetterApi.writeAiLetter({
        bureau: "experian",
        itemDescription: "Chase Sapphire",
        reason: "I paid on time",
      });

      expect((api.post as jest.Mock).mock.calls[0][1].letterDate).toBe("2026-01-05");
    });
  });

  // ADR-0020: strategy and template letters send only their declared inputs and
  // recipient, dated the device's own day. A strategy letter costs credits, so
  // it is never queued or retried; a template letter calls no model.
  describe("writeStrategyLetter and writeTemplateLetter", () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 9, 24, 9, 5) });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it("asks for a strategy letter once, never queued, with the long timeout", async () => {
      (api.post as jest.Mock).mockResolvedValueOnce({ success: true, data: { disputeLetter: "L" } });

      await disputeLetterApi.writeStrategyLetter({
        strategyId: "debt_validation",
        variables: { COLLECTOR_NAME: "Acme Recovery" },
        recipientAddress: "PO Box 1",
        accountNumber: "1234",
      });

      expect(api.post).toHaveBeenCalledWith(
        "/disputes/generate",
        {
          mode: "strategy",
          strategyId: "debt_validation",
          variables: { COLLECTOR_NAME: "Acme Recovery" },
          recipientAddress: "PO Box 1",
          accountNumber: "1234",
          letterDate: "2026-10-24",
        },
        { offlineSupport: false, retryCount: 0, timeout: 120_000 },
      );
    });

    it("asks for a template letter for its bureau, never queued", async () => {
      (api.post as jest.Mock).mockResolvedValueOnce({ success: true, data: { disputeLetter: "L" } });

      await disputeLetterApi.writeTemplateLetter({
        templateId: "unauthorized_hard_inquiry",
        variables: { CREDITOR_NAME: "Capital One" },
        bureau: "equifax",
      });

      expect(api.post).toHaveBeenCalledWith(
        "/disputes/generate",
        {
          mode: "template",
          templateId: "unauthorized_hard_inquiry",
          variables: { CREDITOR_NAME: "Capital One" },
          bureau: "equifax",
          letterDate: "2026-10-24",
        },
        { offlineSupport: false },
      );
    });
  });

  describe("getStrategyRecommendations", () => {
    it("should get strategy recommendations", async () => {
      const scenario = {
        disputeType: "late_payment",
        previousAttempts: 0,
        hasEvidence: true,
      };

      (api.post as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: {
          recommendations: [
            {
              strategyId: "1",
              name: "Aggressive",
              confidence: 0.9,
              reasoning: "Best approach",
            },
          ],
        },
      });

      await disputeLetterApi.getStrategyRecommendations(scenario);

      expect(api.post).toHaveBeenCalledWith(
        "/disputes/recommend-strategy",
        scenario,
      );
    });
  });
});

describe("Dispute Resources API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("getTemplate", () => {
    it("reads one template from its id", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({ success: true, data: { template: { id: "obsolete_debt" } } });

      const result = await disputeResourcesApi.getTemplate("obsolete_debt");

      expect(api.get).toHaveBeenCalledWith("/disputes/templates/obsolete_debt");
      expect(result.data).toEqual({ template: { id: "obsolete_debt" } });
    });
  });

  describe("getTemplates", () => {
    it("should fetch templates", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: { templates: [{ id: "1", name: "Template 1" }] },
      });

      await disputeResourcesApi.getTemplates();

      expect(api.get).toHaveBeenCalledWith("/disputes/templates", {
        enableCache: true,
        cacheTime: 1800000,
      });
    });
  });

  describe("getStrategies", () => {
    it("should fetch strategies", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: { strategies: [] },
      });

      await disputeResourcesApi.getStrategies();

      expect(api.get).toHaveBeenCalledWith("/disputes/strategies", {
        enableCache: true,
        cacheTime: 1800000,
      });
    });
  });

  describe("getReasons", () => {
    it("should fetch dispute reasons", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: { reasons: [] },
      });

      await disputeResourcesApi.getReasons();

      expect(api.get).toHaveBeenCalledWith("/disputes/reasons", {
        enableCache: true,
        cacheTime: 3600000,
      });
    });
  });
});
