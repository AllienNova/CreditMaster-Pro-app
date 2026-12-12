/**
 * @jest-environment node
 *
 * R-SEC-02 (G-002): in production, a deny-by-default flag that cannot be read
 * enforces. Runs the middleware against the real edge flag reader, with only
 * the flag fetch and the session lookup faked.
 */

// Same NextResponse patch as middleware.test.ts: the node build lacks the
// statics the middleware uses.
jest.mock("next/server", () => {
  const actual = jest.requireActual("next/server");
  const RealNR = actual.NextResponse;
  const Patched = {
    next: (init?: { headers?: Headers }) => new RealNR(null, { status: 200, headers: init?.headers }),
    json: (body: unknown, init?: { status?: number }) =>
      new RealNR(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { "content-type": "application/json" },
      }),
    redirect: (url: string | URL, status = 307) =>
      new RealNR(null, { status, headers: { location: String(url) } }),
  };
  return { ...actual, NextResponse: Patched };
});

const mockGetUser = jest.fn();
jest.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getUser: (...a: unknown[]) => mockGetUser(...a) } }),
}));
jest.mock("@/lib/auth/resolve-role", () => ({ resolveRoleFromDb: jest.fn() }));

import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { __clearEdgeFlagCache } from "@/lib/flags/edge";

const ORIGINAL_ENV = { ...process.env };
const request = (path: string) => new NextRequest(`https://app.fynvita.com${path}`, { method: "GET" });

describe("middleware: unreadable deny-by-default flag (R-SEC-02)", () => {
  beforeEach(() => {
    __clearEdgeFlagCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    mockGetUser.mockResolvedValue({ data: { user: null } });
    global.fetch = jest.fn(async () => {
      throw new Error("supabase unreachable");
    }) as unknown as typeof fetch;
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    jest.restoreAllMocks();
  });

  it("denies an unlisted /api route without a session in production", async () => {
    (process.env as Record<string, string>).NODE_ENV = "production";
    const res = await middleware(request("/api/financial/budgets"));
    expect(res.status).toBe(401);
  });

  it("still lets a public /api route through in production", async () => {
    (process.env as Record<string, string>).NODE_ENV = "production";
    const res = await middleware(request("/api/health"));
    expect(res.status).not.toBe(401);
  });

  it("does not deny outside production", async () => {
    (process.env as Record<string, string>).NODE_ENV = "development";
    const res = await middleware(request("/api/financial/budgets"));
    expect(res.status).not.toBe(401);
  });
});
