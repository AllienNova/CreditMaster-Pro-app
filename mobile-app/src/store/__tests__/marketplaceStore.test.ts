/** Marketplace store. Lists are kept apart by category. */
import { sectionFor, useMarketplaceStore } from "../marketplaceStore";

jest.mock("../../services/api/marketplace", () => ({
  __esModule: true,
  default: {
    getProducts: jest.fn(),
    getProviders: jest.fn(),
    getTradelines: jest.fn(),
  },
}));

const api = jest.requireMock("../../services/api/marketplace").default as Record<
  "getProducts" | "getProviders" | "getTradelines",
  jest.Mock
>;

const store = () => useMarketplaceStore.getState();
const rows = [{ id: "1", name: "One" }];

beforeEach(() => store().reset());

it("starts as pending, so nothing reads as an empty list before it is asked", () => {
  expect(sectionFor(store().products, "education")).toEqual({
    items: [],
    isLoading: true,
    error: null,
  });
  expect(store().tradelines.isLoading).toBe(true);
});

describe.each([
  ["getProviders", () => store().fetchProviders("a"), () => store().providers.a],
  ["getProducts", () => store().fetchProducts("a"), () => store().products.a],
  ["getTradelines", () => store().fetchTradelines(), () => store().tradelines],
] as const)("%s", (method, fetch, section) => {
  it("keeps the rows", async () => {
    api[method].mockResolvedValue({ success: true, data: rows });
    await fetch();
    expect(section()).toEqual({ items: rows, isLoading: false, error: null });
  });

  it("is loading while it waits", async () => {
    let answer: (value: unknown) => void = () => undefined;
    api[method].mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const waiting = fetch();
    expect(section().isLoading).toBe(true);
    answer({ success: true, data: [] });
    await waiting;
    expect(section().isLoading).toBe(false);
  });

  it("keeps the server's reason for a failure", async () => {
    api[method].mockResolvedValue({
      success: false,
      error: { message: "Service unavailable" },
    });
    await fetch();
    expect(section().error).toBe("Service unavailable");
    expect(section().items).toEqual([]);
  });

  it("still reports a failure that came with no reason", async () => {
    api[method].mockResolvedValue({ success: false });
    await fetch();
    expect(section().error).toBeTruthy();
    api[method].mockRejectedValue("odd");
    await fetch();
    expect(section().error).toBeTruthy();
  });

  it("catches a thrown error", async () => {
    api[method].mockRejectedValue(new Error("Network error"));
    await fetch();
    expect(section()).toEqual({
      items: [],
      isLoading: false,
      error: "Network error",
    });
  });
});

it("does not let one category change another", async () => {
  api.getProviders.mockResolvedValueOnce({ success: true, data: rows });
  await store().fetchProviders("legal");
  api.getProviders.mockRejectedValueOnce(new Error("down"));
  await store().fetchProviders("coaching");
  expect(store().providers.legal.items).toEqual(rows);
  expect(store().providers.legal.error).toBeNull();
  expect(store().providers.coaching.error).toBe("down");
});

it("reset clears everything", async () => {
  api.getProviders.mockResolvedValue({ success: true, data: rows });
  await store().fetchProviders("legal");
  store().reset();
  expect(store().providers).toEqual({});
});
