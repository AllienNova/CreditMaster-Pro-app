/**
 * Negative-auth tests for /api/trading/risk (TASK-AUTH-03e)
 */

import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) =>
      mockValidateFromHeaders(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
const mockMaybeSingle = jest.fn();
const mockUpsert = jest.fn();
jest.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => mockMaybeSingle() }) }),
      upsert: (...args: unknown[]) => mockUpsert(...args),
    }),
  },
}));
jest.mock("@/lib/trading/positions", () => ({
  createPositionManager: jest.fn(),
}));

import { GET, POST } from "../route";
import { createPositionManager } from "@/lib/trading/positions";

function createMockRequest(
  url: string,
  method = "GET",
  body: unknown = {},
): NextRequest {
  return {
    url,
    method,
    json: jest.fn().mockResolvedValue(body),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/trading/risk", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
  });

  it("GET returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await GET(
      createMockRequest("http://localhost:3000/api/trading/risk"),
    );
    expect(res.status).toBe(401);
  });

  it("POST returns 401 when the request is not authenticated (TASK-AUTH-03e)", async () => {
    const res = await POST(
      createMockRequest("http://localhost:3000/api/trading/risk", "POST"),
    );
    expect(res.status).toBe(401);
  });
});

describe("/api/trading/risk", () => {
  const URL_BASE = "http://localhost:3000/api/trading/risk";
  const setEquity = jest.fn();

  beforeEach(() => {
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "u-1", email: "u@example.test" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
    mockUpsert.mockResolvedValue({ error: null });
    (createPositionManager as jest.Mock).mockReturnValue({
      loadPositions: jest.fn().mockResolvedValue(undefined),
      getSummary: () => ({
        grossExposure: 5000,
        netExposure: 5000,
        totalPositions: 1,
        longPositions: 1,
        shortPositions: 0,
        largestPosition: 5000,
        dayPL: -400,
        weekPL: 0,
        monthPL: 0,
      }),
      getOpenPositions: () => [{ riskPercent: 0.03 }],
      setAccountEquity: setEquity,
    });
  });

  const stored = (row: object | null) =>
    mockMaybeSingle.mockResolvedValue({ data: row, error: null });
  const metrics = async () => (await (await GET(createMockRequest(URL_BASE))).json()).data;
  const post = (body: object) => POST(createMockRequest(URL_BASE, "POST", body));

  it.each([null, { settings: {}, kill_switch: null, equity: null, peak_equity: null }])(
    "measures nothing against an invented equity (%j)",
    async (row) => {
      stored(row);
      expect(await metrics()).toMatchObject({
        portfolioHeat: null,
        heatUtilization: null,
        currentDrawdown: null,
        dailyPLPercent: null,
        riskScore: null,
        riskLevel: null,
        dailyPL: -400,
        drawdownScaleFactor: 1,
        canTrade: true,
      });
    },
  );

  it("measures limits against the stored equity", async () => {
    stored({ settings: {}, kill_switch: null, equity: 10000, peak_equity: 10700 });
    const data = await metrics();
    expect(setEquity).toHaveBeenCalledWith(10000);
    expect(data.heatUtilization).toEqual(expect.any(Number));
    expect(data.dailyPLPercent).toBeCloseTo(-0.04);
    expect(data.currentDrawdown).toBeCloseTo(700 / 10700);
    expect(data.drawdownScaleFactor).toBe(0.5);
    expect(data.riskLevel).toBe("medium");
    expect(data.blockReasons).toEqual(["Daily loss limit reached"]);
  });

  it.each([
    [8000, "critical", 0.25],
    [8800, "high", 0.25],
    [10000, "low", 1],
  ])("grades equity %d as %s", async (equity, level, scale) => {
    stored({ settings: {}, kill_switch: null, equity, peak_equity: 10000 });
    const data = await metrics();
    expect(data.riskLevel).toBe(level);
    expect(data.drawdownScaleFactor).toBe(scale);
  });

  it("reads a switch with no recorded state as on, as the order routes do", async () => {
    stored({ settings: {}, kill_switch: {}, equity: null, peak_equity: null });
    const data = await metrics();
    expect(data.canTrade).toBe(false);
    expect(data.blockReasons).toContain("Kill switch active");
  });

  it("answers 500, not an inactive kill switch, when the read fails", async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: { message: "down" } });
    const res = await GET(createMockRequest(`${URL_BASE}?action=killswitch`));
    expect(res.status).toBe(500);
  });

  it("answers 500 when the kill switch could not be saved", async () => {
    stored(null);
    mockUpsert.mockResolvedValue({ error: { message: "down" } });
    expect((await post({ action: "activateKillSwitch" })).status).toBe(500);
  });

  it("starts the peak at the first equity a person sets, and keeps a higher peak", async () => {
    stored(null);
    expect((await (await post({ action: "updateEquity", equity: 2500 })).json()).data).toEqual({
      equity: 2500,
      peakEquity: 2500,
    });
    stored({ settings: {}, kill_switch: null, equity: 2500, peak_equity: 3000 });
    expect((await (await post({ action: "updateEquity", equity: 2600 })).json()).data).toEqual({
      equity: 2600,
      peakEquity: 3000,
    });
  });

  it("will not reset a peak it has no equity for", async () => {
    stored(null);
    expect((await post({ action: "resetPeak" })).status).toBe(400);
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});
