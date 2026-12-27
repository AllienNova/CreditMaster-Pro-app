import { connectBankWithPlaid, PlaidLinkCancelled } from "../open-plaid-link";

type Exit = { display_message?: string | null; error_message?: string | null } | null;

let mockDestroyed = 0;

function installPlaid(behaviour: "success" | "cancel" | "error" | "silent-error") {
  window.Plaid = {
    create: ({ onSuccess, onExit }) => ({
      destroy: () => {
        mockDestroyed += 1;
      },
      open: () => {
        if (behaviour === "success") {
          onSuccess("public-sandbox-real", {
            institution: { name: "Chase" },
            accounts: [{ mask: "0042" }, { mask: "1111" }],
          });
        } else if (behaviour === "cancel") {
          onExit(null);
        } else if (behaviour === "error") {
          onExit({ display_message: "Your bank is temporarily unavailable." } as Exit);
        } else {
          onExit({ display_message: null, error_message: "INSTITUTION_ERROR" } as Exit);
        }
      },
    }),
  };
}

describe("connectBankWithPlaid", () => {
  let posts: Array<{ url: string; body: unknown }>;

  beforeEach(() => {
    posts = [];
    global.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      posts.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
      if (String(url).endsWith("/link-token")) {
        return { ok: true, json: async () => ({ success: true, data: { linkToken: "link-tok" } }) };
      }
      return { ok: true, json: async () => ({ success: true }) };
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    delete window.Plaid;
    mockDestroyed = 0;
  });

  it("treats an error without a display message as an error, not a cancel", async () => {
    installPlaid("silent-error");
    await expect(connectBankWithPlaid()).rejects.toThrow("INSTITUTION_ERROR");
  });

  it("cleans up the Link iframe after a successful connection", async () => {
    installPlaid("success");
    await connectBankWithPlaid();
    expect(mockDestroyed).toBe(1);
  });

  it("exchanges the public token Plaid Link returns — never an invented one", async () => {
    installPlaid("success");
    const result = await connectBankWithPlaid();

    expect(result).toEqual({ institutionName: "Chase", mask: "0042", accountCount: 2 });
    const exchange = posts.find((p) => p.url.endsWith("/exchange-token"));
    expect(exchange?.body).toEqual({ publicToken: "public-sandbox-real" });
  });

  it("reports a user-closed Link as a cancellation, without exchanging", async () => {
    installPlaid("cancel");
    await expect(connectBankWithPlaid()).rejects.toBeInstanceOf(PlaidLinkCancelled);
    expect(posts.some((p) => p.url.endsWith("/exchange-token"))).toBe(false);
  });

  it("surfaces Plaid's own error message", async () => {
    installPlaid("error");
    await expect(connectBankWithPlaid()).rejects.toThrow(
      "Your bank is temporarily unavailable.",
    );
  });

  it("fails clearly when no link token is issued", async () => {
    global.fetch = (async () => ({ ok: false, json: async () => ({}) })) as unknown as typeof fetch;
    await expect(connectBankWithPlaid()).rejects.toThrow(/unavailable/);
  });

  it("reads the token only where the route puts it, under data", async () => {
    // /api/financial/plaid/link-token answers { success, data: { linkToken } };
    // a top-level linkToken was a fallback for a shape the route never sends.
    global.fetch = (async () => ({
      ok: true,
      json: async () => ({ success: true, linkToken: "top-level" }),
    })) as unknown as typeof fetch;
    await expect(connectBankWithPlaid()).rejects.toThrow(/unavailable/);
  });
});
