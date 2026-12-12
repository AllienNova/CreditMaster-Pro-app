/**
 * GET /api/disputes/templates/[id] (ADR-0020).
 *
 * The real catalogue, not a mock: what is worth pinning is that this route,
 * the collection and template mode all read the same templates. Until
 * 2026-10-24 the two template routes read a second catalogue with other ids.
 */

import { NextRequest } from "next/server";
import { ALL_DISPUTE_TEMPLATES } from "@/lib/prompts/dispute-templates";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) => mockValidateFromHeaders(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));

import { GET } from "../route";
import { GET as LIST } from "../../route";

function request(path: string): NextRequest {
  const url = `http://localhost:3000/api/disputes/templates${path}`;
  return { url, method: "GET", headers: new Headers(), nextUrl: new URL(url) } as unknown as NextRequest;
}

beforeEach(() => {
  mockValidateFromHeaders.mockResolvedValue({ valid: true, user: { id: "user-1", email: "user@example.com" } });
  mockResolveRoleFromDb.mockResolvedValue("user");
});

it("answers 400 for a request whose path names no template", async () => {
  const url = "http://localhost:3000/";
  const bare = { url, method: "GET", headers: new Headers(), nextUrl: new URL(url) } as unknown as NextRequest;

  const res = await GET(bare);

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ success: false, error: "Invalid template id" });
});

it("returns 401 when not authenticated", async () => {
  mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });

  expect((await GET(request("/obsolete_debt"))).status).toBe(401);
});

it("serves each template the collection lists, as the collection lists it", async () => {
  const list = await (await LIST(request(""))).json();

  for (const listed of list.data.templates) {
    const res = await GET(request(`/${listed.id}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { template: listed } });
  }
  expect(list.data.templates).toHaveLength(ALL_DISPUTE_TEMPLATES.length);
});

it("answers 404, naming the id, for a well-formed id that names no template", async () => {
  const res = await GET(request("/late_payment_goodwill"));

  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ success: false, error: 'No template with id "late_payment_goodwill"' });
});

it.each([
  ["Obsolete_Debt", "upper case"],
  ["late-payment-goodwill", "the other catalogue's dashes"],
  ["obsolete debt", "a space"],
  ["_leading", "a leading underscore"],
])("refuses %j as no id at all (%s)", async (id) => {
  const res = await GET(request(`/${encodeURIComponent(id)}`));

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ success: false, error: "Invalid template id" });
});

it("cannot be reached by path traversal, because URL parsing removes it first", async () => {
  // new URL(".../templates/../../etc/passwd") normalises the path to
  // "/api/etc/passwd": the segment read is "passwd", which names no template.
  expect((await GET(request("/../../etc/passwd"))).status).toBe(404);
});
