/**
 * Fynvita Credit API Service Tests
 */

import {
  creditScoreApi,
  creditMonitoringApi,
  creditReportApi,
  type MonitoringAlertSource,
} from "../credit";
import { api } from "../client";

// Mock the API client
jest.mock("../client", () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}));

const WIRE_SCORES = {
  equifax: {
    id: "b",
    userId: "u1",
    bureau: "equifax",
    score: 705,
    scoreDate: "2026-01-10T00:00:00.000Z",
    factors: [],
    createdAt: "2026-01-10T00:00:00.000Z",
  },
  experian: {
    id: "a",
    userId: "u1",
    bureau: "experian",
    score: 720,
    scoreDate: "2026-01-15T00:00:00.000Z",
    factors: [],
    createdAt: "2026-01-15T00:00:00.000Z",
  },
};

describe("Credit Score API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("getScores", () => {
    // The route answers an object keyed by bureau. The client used to declare
    // an array, so the store called .reduce on an object and threw.
    it("turns the bureau-keyed object into a list, without inventing a change", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: WIRE_SCORES,
      });

      const result = await creditScoreApi.getScores();

      expect(api.get).toHaveBeenCalledWith("/credit-monitoring/scores", {
        enableCache: true,
        cacheTime: 300000,
      });
      expect(result).toEqual({
        success: true,
        data: [
          {
            id: "a",
            userId: "u1",
            bureau: "experian",
            score: 720,
            date: "2026-01-15T00:00:00.000Z",
            lastUpdated: "2026-01-15T00:00:00.000Z",
          },
          {
            id: "b",
            userId: "u1",
            bureau: "equifax",
            score: 705,
            date: "2026-01-10T00:00:00.000Z",
            lastUpdated: "2026-01-10T00:00:00.000Z",
          },
        ],
      });
    });

    it("keeps a failure as a failure, never an empty list", async () => {
      const failure = {
        success: false,
        error: { code: "HTTP_500", message: "down" },
      };
      (api.get as jest.Mock).mockResolvedValueOnce(failure);

      expect(await creditScoreApi.getScores()).toEqual(failure);
    });
  });

  describe("getScoreByBureau", () => {
    // There is no per-bureau route: the collection carries every bureau and the
    // selection happens here.
    it("reads the collection and selects the requested bureau", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: WIRE_SCORES,
      });

      const result = await creditScoreApi.getScoreByBureau("equifax");

      expect(api.get).toHaveBeenCalledWith("/credit-monitoring/scores");
      expect(result.data?.score).toBe(705);
    });

    it("returns undefined rather than the wrong bureau when absent", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: WIRE_SCORES,
      });

      const result = await creditScoreApi.getScoreByBureau("transunion");

      expect(result.data).toBeUndefined();
    });
  });

  describe("getHistory", () => {
    it("should fetch score history with params", async () => {
      const mockHistory = { dataPoints: [] };

      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: mockHistory,
      });

      await creditScoreApi.getHistory("experian", 180);

      // The route reads `bureau` and `days`. It reads no `months` at all, and
      // answers 400 without a bureau — so the previous assertion here
      // (`?months=6`, and a second case with NO params) was pinning a call
      // that failed every single time it was made.
      expect(api.get).toHaveBeenCalledWith(
        "/credit-monitoring/history?bureau=experian&days=180",
      );
    });

    it("defaults to a year when no window is given", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({ success: true, data: {} });

      await creditScoreApi.getHistory("transunion");

      expect(api.get).toHaveBeenCalledWith(
        "/credit-monitoring/history?bureau=transunion&days=365",
      );
    });
  });

  describe("getFactors", () => {
    it("should fetch credit factors", async () => {
      // The route's own envelope: what it measured, and what it could not.
      const mockFactors = {
        factors: [],
        unavailable: [
          {
            id: "new_credit",
            name: "New Credit",
            percentImpact: 10,
            blockedBy: "Needs a linked credit report.",
          },
        ],
      };

      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: mockFactors,
      });

      const result = await creditScoreApi.getFactors();

      expect(api.get).toHaveBeenCalledWith("/credit/factors");
      expect(result.data).toEqual(mockFactors);
    });
  });
});

describe("Credit Monitoring API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("settings", () => {
    it("reads and writes the same whole object", async () => {
      const settings = {
        experianEnabled: true,
        equifaxEnabled: false,
        transunionEnabled: true,
        alertPreferences: {
          scoreChanges: true,
          newAccounts: true,
          inquiries: true,
          addressChanges: true,
          fraudAlerts: true,
          emailNotifications: true,
          smsNotifications: false,
        },
        scoreChangeThreshold: 10,
      };
      await creditMonitoringApi.getSettings();
      expect(api.get).toHaveBeenCalledWith("/credit-monitoring/settings");
      await creditMonitoringApi.saveSettings(settings);
      expect(api.put).toHaveBeenCalledWith(
        "/credit-monitoring/settings",
        settings,
      );
    });
  });

  describe("getAlerts", () => {
    const wire = (type: MonitoringAlertSource, extra = {}) => ({
      id: type,
      userId: "u1",
      type,
      title: "A title",
      message: "What happened",
      severity: "high",
      read: false,
      createdAt: "2026-01-15T00:00:00.000Z",
      ...extra,
    });

    it("sends the filters the route reads", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({ success: true, data: [] });

      const result = await creditMonitoringApi.getAlerts({
        limit: 10,
        unreadOnly: true,
        severity: "high",
      });

      expect(api.get).toHaveBeenCalledWith(
        "/credit-monitoring/alerts?limit=10&unreadOnly=true&severity=high",
      );
      expect(result.data).toEqual({ items: [] });
    });

    it("maps the plain array the route sends: message and read included", async () => {
      (api.get as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: [
          wire("score_decrease", { bureau: "experian" }),
          wire("identity_theft", { read: true }),
        ],
      });

      const result = await creditMonitoringApi.getAlerts();

      expect(api.get).toHaveBeenCalledWith("/credit-monitoring/alerts");
      expect(result.data?.items).toEqual([
        expect.objectContaining({
          type: "score_change",
          sourceType: "score_decrease",
          description: "What happened",
          acknowledged: false,
          bureau: "experian",
        }),
        expect.objectContaining({
          type: "fraud_alert",
          sourceType: "identity_theft",
          acknowledged: true,
          bureau: "",
        }),
      ]);
    });
  });

  describe("acknowledgeAlert", () => {
    it("PATCHes the collection with the alert id in the body", async () => {
      (api.patch as jest.Mock).mockResolvedValueOnce({ success: true });

      await creditMonitoringApi.acknowledgeAlert("alert-123");

      // No per-alert sub-route exists; route.ts:63 reads `alertId` from the body.
      expect(api.patch).toHaveBeenCalledWith("/credit-monitoring/alerts", {
        alertId: "alert-123",
      });
    });
  });

  describe("acknowledgeAllAlerts", () => {
    it("PATCHes the collection with markAllAsRead", async () => {
      (api.patch as jest.Mock).mockResolvedValueOnce({ success: true });

      await creditMonitoringApi.acknowledgeAllAlerts();

      // route.ts:61 branches on `markAllAsRead`.
      expect(api.patch).toHaveBeenCalledWith("/credit-monitoring/alerts", {
        markAllAsRead: true,
      });
    });
  });
});

describe("Credit Report API", () => {
  /*
   * The getReport suite is gone with the method.
   *
   * It asserted `api.get("/credit/reports/report-1")` — a route that has never
   * existed — so it locked in the '/' vs '-' drift rather than catching it: the
   * real route is /credit-repair/reports/:id. The method had no callers either;
   * app/reports/[id].tsx uses creditRepairApi.getReport, which fetches the
   * correct path and is covered by ReportDetailScreen.test.tsx.
   */

  describe("analyzeReport", () => {
    it("should request AI analysis", async () => {
      (api.post as jest.Mock).mockResolvedValueOnce({
        success: true,
        data: { summary: "Analysis" },
      });

      await creditReportApi.analyzeReport("report-1");

      expect(api.post).toHaveBeenCalledWith("/credit-bureau/analyze", {
        reportId: "report-1",
      });
    });
  });
});
