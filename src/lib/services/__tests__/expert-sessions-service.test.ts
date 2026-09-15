/** @jest-environment node */
import { createClient } from "@supabase/supabase-js";
import { ExpertSessionsService } from "../expert-sessions-service";

jest.mock("@supabase/supabase-js", () => ({ createClient: jest.fn() }));

const row = {
  id: "expert-1",
  user_id: "private-account",
  email: "private@example.com",
  first_name: "Ada",
  last_name: "Nwosu",
  avatar_url: null,
  headline: "Financial planner",
  bio: "Retirement planning",
  firm_name: null,
  certifications: [
    {
      name: "CFP",
      issuingBody: "CFP Board",
      isVerified: true,
      documentUrl: "private-document",
    },
  ],
  specialties: [{ id: "tax", name: "Tax Planning" }],
  years_experience: 12,
  hourly_rate: 180.5,
  currency: "USD",
  offers_free_consult: true,
  free_consult_minutes: 20,
  total_sessions: 2,
  average_rating: 4.5,
  review_count: 2,
  response_rate: 100,
};

function serviceResult(data: unknown[] | null, error: unknown = null) {
  const query = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    lte: jest.fn().mockReturnThis(),
    contains: jest.fn().mockReturnThis(),
    order: jest.fn(),
  };
  query.order.mockReturnValueOnce(query).mockResolvedValueOnce({ data, error });
  const from = jest.fn().mockReturnValue(query);
  jest
    .mocked(createClient)
    .mockReturnValue({ from } as unknown as ReturnType<typeof createClient>);
  return {
    query,
    from,
    service: new ExpertSessionsService("http://localhost", "test-key"),
  };
}

describe("expert directory database query", () => {
  beforeEach(() => jest.clearAllMocks());

  it("selects only public columns from verified advisers with deterministic ordering", async () => {
    const { query, from, service } = serviceResult([row]);
    const result = await service.getExperts();
    expect(from).toHaveBeenCalledWith("experts");
    expect(query.eq).toHaveBeenCalledWith("status", "verified");
    const columns = query.select.mock.calls[0][0]
      .split(",")
      .map((column: string) => column.trim());
    expect(columns).not.toEqual(
      expect.arrayContaining([
        "*",
        "email",
        "phone",
        "user_id",
        "license_number",
      ]),
    );
    for (const privateColumn of [
      "*",
      "email",
      "phone",
      "user_id",
      "license_number",
    ])
      expect(columns).not.toContain(privateColumn);
    expect(query.order.mock.calls).toEqual([
      ["average_rating", { ascending: false }],
      ["id"],
    ]);
    expect(result[0]).toMatchObject({ firstName: "Ada", hourlyRate: 180.5 });
    expect(result[0]).not.toHaveProperty("email");
    expect(result[0]).not.toHaveProperty("userId");
    expect(result[0].certifications).toEqual([
      { name: "CFP", issuingBody: "CFP Board", isVerified: true },
    ]);
  });

  it("honors zero limits and all requested specialties", async () => {
    const { query, service } = serviceResult([]);
    await service.getExperts({
      minRating: 0,
      maxRate: 0,
      specialties: ["tax", "retirement"],
    });
    expect(query.gte).toHaveBeenCalledWith("average_rating", 0);
    expect(query.lte).toHaveBeenCalledWith("hourly_rate", 0);
    expect(query.contains).toHaveBeenCalledWith(
      "specialties",
      '[{"id":"tax"},{"id":"retirement"}]',
    );
  });

  it("serializes specialties as JSONB containment through the real database client", async () => {
    const { createClient: realCreateClient } = jest.requireActual<
      typeof import("@supabase/supabase-js")
    >("@supabase/supabase-js");
    const requests: string[] = [];
    const fetcher: typeof fetch = async (input) => {
      requests.push(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      );
      return new Response("[]", {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const client = realCreateClient("http://localhost", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    });
    jest
      .mocked(createClient)
      .mockReturnValue(client as unknown as ReturnType<typeof createClient>);
    const service = new ExpertSessionsService("http://localhost", "test-key");

    await service.getExperts({
      minRating: 0,
      maxRate: 0,
      specialties: ["tax", "retirement"],
    });

    expect(requests).toHaveLength(1);
    const params = new URL(requests[0]).searchParams;
    expect(params.get("specialties")).toBe(
      'cs.[{"id":"tax"},{"id":"retirement"}]',
    );
    expect(params.get("status")).toBe("eq.verified");
    expect(params.get("average_rating")).toBe("gte.0");
    expect(params.get("hourly_rate")).toBe("lte.0");
  });

  it("returns a valid empty directory without inventing advisers", async () => {
    const { service } = serviceResult(null);
    await expect(service.getExperts()).resolves.toEqual([]);
  });

  it("propagates database failure instead of presenting an empty directory", async () => {
    const failure = new Error("database unavailable");
    const { service } = serviceResult(null, failure);
    await expect(service.getExperts()).rejects.toBe(failure);
  });

  it("rejects malformed stored data", async () => {
    const { service } = serviceResult([{ ...row, hourly_rate: -1 }]);
    await expect(service.getExperts()).rejects.toThrow();
  });
});
