/**
 * @jest-environment node
 *
 * AUTH-04 — Edge-safe feature-flag reader (`isFlagEnabledEdge`).
 */

import {
  isFlagEnabledEdge,
  readFlagEdge,
  shouldEnforceDenyByDefault,
  __clearEdgeFlagCache,
} from "@/lib/flags/edge";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  __clearEdgeFlagCache();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  jest.restoreAllMocks();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

function mockFetch(impl: () => Promise<Response>) {
  global.fetch = jest.fn(impl) as unknown as typeof fetch;
}

describe("isFlagEnabledEdge", () => {
  it("returns true when the flag row is enabled", async () => {
    mockFetch(async () =>
      new Response(JSON.stringify([{ enabled: true }]), { status: 200 }),
    );
    expect(await isFlagEnabledEdge("auth.deny_by_default")).toBe(true);
  });

  it("returns false when the flag row is disabled", async () => {
    mockFetch(async () =>
      new Response(JSON.stringify([{ enabled: false }]), { status: 200 }),
    );
    expect(await isFlagEnabledEdge("auth.deny_by_default")).toBe(false);
  });

  it("returns false when no flag row exists", async () => {
    mockFetch(async () => new Response(JSON.stringify([]), { status: 200 }));
    expect(await isFlagEnabledEdge("auth.deny_by_default")).toBe(false);
  });

  it("fails safe (false) when env is missing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(await isFlagEnabledEdge("auth.deny_by_default")).toBe(false);
  });

  it("fails safe (false) on a non-OK HTTP response", async () => {
    mockFetch(async () => new Response("err", { status: 500 }));
    expect(await isFlagEnabledEdge("auth.deny_by_default")).toBe(false);
  });

  it("fails safe (false) on a network error", async () => {
    mockFetch(async () => {
      throw new Error("network down");
    });
    expect(await isFlagEnabledEdge("auth.deny_by_default")).toBe(false);
  });

  it("fails safe (false) when the row shape is malformed", async () => {
    mockFetch(async () =>
      new Response(JSON.stringify([{ enabled: "yes" }]), { status: 200 }),
    );
    expect(await isFlagEnabledEdge("auth.deny_by_default")).toBe(false);
  });

  it("sends the service-role key as apikey and bearer auth", async () => {
    const fetchSpy = jest.fn(async () =>
      new Response(JSON.stringify([{ enabled: true }]), { status: 200 }),
    );
    global.fetch = fetchSpy as unknown as typeof fetch;

    await isFlagEnabledEdge("auth.deny_by_default");

    const [url, init] = fetchSpy.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain("/rest/v1/feature_flags?key=eq.");
    const headers = init.headers as Record<string, string>;
    expect(headers.apikey).toBe("service-role-key");
    expect(headers.Authorization).toBe("Bearer service-role-key");
  });

  it("caches within the TTL window (single fetch for repeated reads)", async () => {
    const fetchSpy = jest.fn(async () =>
      new Response(JSON.stringify([{ enabled: true }]), { status: 200 }),
    );
    global.fetch = fetchSpy as unknown as typeof fetch;

    await isFlagEnabledEdge("auth.deny_by_default");
    await isFlagEnabledEdge("auth.deny_by_default");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

function setNodeEnv(value: string) {
  (process.env as Record<string, string>).NODE_ENV = value;
}

describe("readFlagEdge (R-SEC-02): a failed read is not an OFF flag", () => {
  it.each([
    ["missing env", () => { delete process.env.SUPABASE_SERVICE_ROLE_KEY; }, "missing_env"],
    ["a non-OK response", () => mockFetch(async () => new Response("err", { status: 503 })), "http_error"],
    ["a network error", () => mockFetch(async () => { throw new Error("down"); }), "network_error"],
    ["no row", () => mockFetch(async () => new Response("[]", { status: 200 })), "missing_row"],
    ["a malformed row", () => mockFetch(async () => new Response(JSON.stringify([{ enabled: 1 }]), { status: 200 })), "malformed_row"],
  ])("reports %s as a failure", async (_label, arrange, reason) => {
    arrange();
    expect(await readFlagEdge("auth.deny_by_default")).toEqual({ ok: false, reason });
  });

  it("does not cache a failed read", async () => {
    mockFetch(async () => new Response("err", { status: 500 }));
    await readFlagEdge("auth.deny_by_default");
    mockFetch(async () => new Response(JSON.stringify([{ enabled: true }]), { status: 200 }));
    expect(await readFlagEdge("auth.deny_by_default")).toEqual({ ok: true, enabled: true });
  });
});

describe("shouldEnforceDenyByDefault (R-SEC-02)", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it.each([true, false])("follows a readable flag (%s) in production", async (enabled) => {
    setNodeEnv("production");
    mockFetch(async () => new Response(JSON.stringify([{ enabled }]), { status: 200 }));
    expect(await shouldEnforceDenyByDefault()).toBe(enabled);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("enforces in production when the flag fetch throws, and raises an alert", async () => {
    setNodeEnv("production");
    mockFetch(async () => { throw new Error("supabase unreachable"); });
    expect(await shouldEnforceDenyByDefault()).toBe(true);
    expect(console.error).toHaveBeenCalledWith("[ALERT] deny_by_default_flag_unreadable", {
      alert: "deny_by_default_flag_unreadable",
      reason: "network_error",
      enforcing: true,
    });
  });

  it("enforces in production when the env is missing", async () => {
    setNodeEnv("production");
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(await shouldEnforceDenyByDefault()).toBe(true);
  });

  it("does not enforce outside production when the flag cannot be read", async () => {
    setNodeEnv("development");
    mockFetch(async () => { throw new Error("no local stack"); });
    expect(await shouldEnforceDenyByDefault()).toBe(false);
    expect(console.error).toHaveBeenCalledWith(
      "[ALERT] deny_by_default_flag_unreadable",
      expect.objectContaining({ enforcing: false }),
    );
  });
});
