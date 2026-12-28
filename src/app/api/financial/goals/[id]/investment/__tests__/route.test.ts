import type { NextRequest } from "next/server";

const mockSingle = jest.fn();
jest.mock("@/lib/auth/api-guard", () => ({
  withPermission:
    (
      _permission: string,
      handler: (request: NextRequest, user: { id: string }) => unknown,
    ) =>
    (request: NextRequest) =>
      handler(request, { id: "user-1" }),
}));
const mockEq = jest.fn();
jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => {
    const chain = {
      from: () => chain,
      select: () => chain,
      eq: (...args: unknown[]) => {
        mockEq(...args);
        return chain;
      },
      single: () => mockSingle(),
    };
    return chain;
  },
}));

import { GET } from "../route";

const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;

async function readPlan(goal: Record<string, unknown> | null) {
  mockSingle.mockResolvedValue({
    data: goal,
    error: goal ? null : { message: "none" },
  });
  const url = "http://localhost/api/financial/goals/goal-7/investment";
  const response = await (GET as (r: NextRequest) => Promise<Response>)({
    url,
    nextUrl: new URL(url),
    headers: new Headers(),
  } as unknown as NextRequest);
  return { status: response.status, body: await response.json() };
}

const goal = {
  id: "goal-7",
  name: "House",
  type: "home_purchase",
  current_amount: 1000,
  target_amount: 40000,
};

describe("GET /api/financial/goals/[id]/investment", () => {
  it("asks for a target date instead of planning from 1970", async () => {
    const { status, body } = await readPlan({ ...goal, target_date: null });
    expect(status).toBe(422);
    expect(body.code).toBe("NO_TARGET_DATE");
    expect(body.error).toMatch(/add a target date/i);
  });

  // Every value the database allows. Only three of them used to work here.
  it.each([
    ["emergency_fund", "bonds"],
    ["debt_payoff", "stocks"],
    ["savings", "stocks"],
    ["investment", "stocks"],
    ["retirement", "stocks"],
    ["home_purchase", "stocks"],
    ["education", "stocks"],
    ["custom", "stocks"],
  ])("plans a long-term %s goal, mostly in %s", async (type, largest) => {
    const target = new Date(Date.now() + 10 * YEAR_MS).toISOString();
    const { status, body } = await readPlan({
      ...goal,
      type,
      target_date: target,
    });
    expect(body.error).toBeUndefined();
    expect(status).toBe(200);
    expect(body.data.goalName).toBe("House");
    expect(body.data.allocation[0].assetClass).toBe(largest);
  });

  it("reads only the signed-in user's goal, and 404s otherwise", async () => {
    const { status } = await readPlan(null);
    expect(status).toBe(404);
    expect(mockEq).toHaveBeenCalledWith("id", "goal-7");
    expect(mockEq).toHaveBeenCalledWith("user_id", "user-1");
  });
});
