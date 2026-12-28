/**
 * Marketplace client: what is kept, what is dropped, and that a failed or
 * unreadable answer is never passed on as an empty list.
 */
jest.mock("../client", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

import api from "../client";
import { marketplaceApi } from "../marketplace";

const get = api.get as jest.Mock;
const post = api.post as jest.Mock;

const ok = (data: unknown) => ({ success: true, data });
const boom = { success: false, error: { code: "HTTP_500", message: "boom" } };

const seller = {
  id: "s1",
  name: "Real Co",
  description: " Says this ",
  website: "https://realco.test",
  rating: 4.9,
  verified: true,
};
const sample = {
  id: "s2",
  name: "Sample Co",
  description: null,
  website: "https://www.Example.com/path",
};

/** Answers each endpoint by its prefix. */
function serve(answers: Record<string, unknown>) {
  get.mockImplementation((endpoint: string) => {
    const key = Object.keys(answers).find((k) => endpoint.startsWith(k));
    return Promise.resolve(key ? answers[key] : boom);
  });
}

describe("getProviders", () => {
  it("drops the sample companies and every unsourced field", async () => {
    serve({ "/marketplace/providers": ok([seller, sample]) });
    const res = await marketplaceApi.getProviders("legal");
    expect(get.mock.calls[0][0]).toBe("/marketplace/providers?category=legal");
    expect(res.data).toEqual([
      {
        id: "s1",
        name: "Real Co",
        description: "Says this",
        website: "https://realco.test",
      },
    ]);
  });

  it.each([
    ["https://example.org", 0],
    ["https://a.example.net:8080/x", 0],
    ["https://user@example.com", 0],
    ["https://notexample.com", 1],
    ["https://example.com.realco.test", 1],
    [null, 1],
  ])("website %s keeps %i", async (website, kept) => {
    serve({ "/marketplace/providers": ok([{ ...seller, website }]) });
    expect((await marketplaceApi.getProviders()).data).toHaveLength(kept);
  });

  it("passes a failure on", async () => {
    serve({});
    expect(await marketplaceApi.getProviders()).toEqual(boom);
  });

  it("treats an unreadable answer as a failure, not as no companies", async () => {
    serve({ "/marketplace/providers": ok({ rows: [] }) });
    const res = await marketplaceApi.getProviders();
    expect(res.success).toBe(false);
    expect(res.error?.code).toBe("UNEXPECTED_RESPONSE");
  });
});

describe("getProducts", () => {
  const product = {
    id: "p1",
    providerId: "s1",
    name: "Course",
    description: "About credit",
    category: "education",
    price: "49.50",
    priceType: "one_time",
    features: { modules: 12 },
    rating: 4.8,
  };

  it("joins the seller, reads the price as a number and drops ratings", async () => {
    serve({
      "/marketplace/products": ok([
        product,
        { ...product, id: "p2", providerId: "s2" },
        { ...product, id: "p3", price: null },
        { ...product, id: "p4", price: "soon" },
        { ...product, id: "p5", features: null },
      ]),
      "/marketplace/providers": ok([seller, sample]),
    });
    const res = await marketplaceApi.getProducts("education");
    expect(res.data?.map((row) => row.id)).toEqual(["p1", "p5"]);
    expect(res.data?.[0]).toMatchObject({
      price: 49.5,
      features: { modules: 12 },
      seller: { name: "Real Co" },
    });
    expect(res.data?.[0]).not.toHaveProperty("rating");
    expect(res.data?.[1].features).toEqual({});
  });

  it("fails when either read fails", async () => {
    serve({ "/marketplace/products": ok([product]) });
    expect((await marketplaceApi.getProducts("education")).success).toBe(false);
    serve({ "/marketplace/providers": ok([seller]) });
    expect((await marketplaceApi.getProducts("education")).success).toBe(false);
  });
});

describe("getTradelines", () => {
  it("joins the seller and leaves the invented score impact behind", async () => {
    serve({
      "/marketplace/tradelines": ok([
        {
          id: "t1",
          providerId: "s1",
          creditLimit: 5000,
          ageMonths: 30,
          utilization: 0,
          price: "300",
          bureausReporting: ["Equifax"],
          estimatedScoreImpact: 45,
          available: true,
        },
        { id: "t2", providerId: "s1" },
        { id: "t3", providerId: "s2" },
      ]),
      "/marketplace/providers": ok([seller, sample]),
    });
    const res = await marketplaceApi.getTradelines();
    expect(res.data).toHaveLength(2);
    expect(res.data?.[0]).toMatchObject({
      price: 300,
      utilization: 0,
      available: true,
    });
    expect(res.data?.[0]).not.toHaveProperty("estimatedScoreImpact");
    expect(res.data?.[1]).toMatchObject({
      price: null,
      bureausReporting: [],
      available: false,
    });
  });

  it("fails when either read fails", async () => {
    serve({ "/marketplace/tradelines": ok([]) });
    expect((await marketplaceApi.getTradelines()).success).toBe(false);
    serve({ "/marketplace/providers": ok([]) });
    expect((await marketplaceApi.getTradelines()).success).toBe(false);
  });
});

describe("challenges", () => {
  it("reads the running ones", async () => {
    serve({ "/gamification/challenges": ok({ challenges: [{ id: "c1" }] }) });
    const res = await marketplaceApi.getChallenges();
    expect(get.mock.calls[0][0]).toBe(
      "/gamification/challenges?status=active",
    );
    expect(res.data).toEqual([{ id: "c1" }]);
  });

  it("fails on an error or an unreadable answer", async () => {
    serve({});
    expect(await marketplaceApi.getChallenges()).toEqual(boom);
    serve({ "/gamification/challenges": ok({}) });
    expect((await marketplaceApi.getChallenges()).success).toBe(false);
  });

  it("joins without an offline queue or a silent retry", async () => {
    post.mockResolvedValue(ok({}));
    await marketplaceApi.joinChallenge("a/b");
    expect(post).toHaveBeenCalledWith(
      "/gamification/challenges/a%2Fb/join",
      undefined,
      { offlineSupport: false, retryCount: 0 },
    );
  });
});
