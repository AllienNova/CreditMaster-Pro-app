/**
 * @jest-environment node
 *
 * The users list: the plan filter reaches the query, and a list never carries
 * the private parts of a profile.
 */
const mockValidate = jest.fn();
const mockResolveRole = jest.fn();
const mockCreateClient = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) => mockValidate(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRole(...args),
}));
jest.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

import { NextRequest } from "next/server";
import { GET } from "../route";

const query = {
  select: jest.fn(),
  or: jest.fn(),
  eq: jest.fn(),
  range: jest.fn(),
  order: jest.fn(),
};

const ask = (search: string) =>
  GET(new NextRequest(`http://localhost:3000/api/admin/users?${search}`));

beforeEach(() => {
  mockValidate.mockResolvedValue({ valid: true, user: { id: "admin-1" } });
  mockResolveRole.mockResolvedValue("admin");
  for (const step of [query.select, query.or, query.eq, query.range])
    step.mockReturnValue(query);
  query.order.mockResolvedValue({ data: [{ id: "u1" }], count: 1, error: null });
  mockCreateClient.mockReturnValue({ from: () => query });
});

it("filters by plan and billing state", async () => {
  const res = await ask("plan=family-duo&status=past_due");
  expect(res.status).toBe(200);
  expect(query.eq).toHaveBeenCalledWith("subscription_tier", "family-duo");
  expect(query.eq).toHaveBeenCalledWith("subscription_status", "past_due");
});

it("asks for no private profile columns", async () => {
  await ask("");
  const columns = String(query.select.mock.calls[0][0]);
  expect(columns).toContain("subscription_tier");
  expect(columns).not.toMatch(
    /\*|bank_details|date_of_birth|address|paypal_email|phone|monthly_income/,
  );
});

it("accepts a plus address in a search and refuses filter syntax", async () => {
  expect((await ask("search=sam%2Bnew%40example.test")).status).toBe(200);
  expect((await ask("search=a%2Crole.eq.admin")).status).toBe(400);
});
