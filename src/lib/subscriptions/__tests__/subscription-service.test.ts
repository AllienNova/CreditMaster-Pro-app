/** @jest-environment node */

/**
 * SubscriptionService against a mocked Supabase client and Stripe service:
 *  - ADR-0016: the webhook sync takes a token, reads Stripe's current state and
 *    hands both to apply_subscription_sync, with every price's tier (WBH-02)
 *  - a user's own cancel and plan change write Stripe's reply the same way
 *  - WBH-04: a write the database refuses throws, so Stripe retries
 *  - ensureStripeCustomer
 *
 * The fence and the entitlement rule are the database function's, tested in
 * supabase/tests/subscription_sync_test.sql.
 *
 * Strategy: jest.isolateModules + jest.doMock so each test group loads a fresh
 * singleton with its own Supabase chain and stripe mock — matching the pattern
 * used in credit-builder-service.test.ts.
 */

// Mark this file as a module so its top-level helpers (makeChain/loadSvc) are
// module-scoped, not global — otherwise they collide with the same-named
// helpers in credit-builder-service.test.ts (TS2393).
export {};

// ── Stripe mock (must be at top, hoisted before any import) ──────────────────

jest.mock("stripe", () =>
  jest.fn().mockImplementation(() => ({
    customers: { retrieve: jest.fn() },
    subscriptions: { create: jest.fn(), update: jest.fn() },
  })),
);

// ── Helpers ───────────────────────────────────────────────────────────────────

type Chain = Record<string, jest.Mock>;

/**
 * Build a minimal Supabase fluent chain.
 * `singleResults` is a queue of { data, error } objects; each call to
 * `.single()` pops the next one. Useful when a test method calls `.single()`
 * more than once (e.g. getUserProfile then getSubscriptionByStripeId).
 *
 * `insertResult` is what `.insert()` resolves to (for handlers that don't
 * chain `.select().single()` after insert).
 */
function makeChain(opts: {
  singleResults?: Array<{ data: unknown; error: unknown }>;
  insertResult?: { data?: unknown; error: unknown };
  updateResult?: { data?: unknown; error: unknown };
} = {}): Chain {
  const singleQueue = opts.singleResults ?? [{ data: null, error: null }];
  let singleIdx = 0;

  const chain: Chain = {};

  chain.select = jest.fn().mockReturnValue(chain);
  chain.insert = jest
    .fn()
    .mockReturnValue(
      opts.insertResult !== undefined ? Promise.resolve(opts.insertResult) : chain,
    );
  chain.update = jest.fn().mockReturnValue(chain);
  chain.upsert = jest.fn().mockReturnValue(chain);
  chain.delete = jest.fn().mockReturnValue(chain);
  chain.eq = jest.fn().mockReturnValue(chain);
  chain.in = jest.fn().mockReturnValue(chain);
  chain.notIn = jest.fn().mockReturnValue(chain);
  chain.is = jest.fn().mockReturnValue(chain);
  chain.order = jest.fn().mockReturnValue(chain);
  chain.limit = jest.fn().mockReturnValue(chain);
  chain.single = jest.fn().mockImplementation(() => {
    const result = singleQueue[Math.min(singleIdx++, singleQueue.length - 1)];
    return Promise.resolve(result);
  });

  // Allow `await chain` (when update/insert is awaited directly)
  chain.then = jest.fn((resolve: (v: unknown) => unknown) =>
    Promise.resolve(opts.updateResult ?? { data: null, error: null }).then(resolve),
  );

  return chain;
}

/** The two database functions: a sync token, then the row as stored. */
function makeRpc(opts: {
  token?: { data: unknown; error: unknown };
  applied?: { data: unknown; error: unknown };
} = {}): jest.Mock {
  return jest.fn((name: string) => {
    if (name === "next_subscription_sync_token") {
      return Promise.resolve(opts.token ?? { data: 41, error: null });
    }
    if (name === "apply_subscription_sync") {
      return Promise.resolve(opts.applied ?? { data: SUBSCRIPTION_ROW, error: null });
    }
    return Promise.reject(new Error(`unexpected rpc ${name}`));
  });
}

/** The arguments apply_subscription_sync was called with, if it was. */
function appliedArgs(rpc: jest.Mock): Record<string, unknown> | undefined {
  return rpc.mock.calls.find(([name]) => name === "apply_subscription_sync")?.[1];
}

const PRICE_TIERS = { price_pro: "pro", price_standard: "standard" };

/** Load a fresh SubscriptionService singleton with supplied mocks. */
async function loadSvc(opts: {
  supabaseChain: Chain;
  rpc?: jest.Mock;
  mockStripeService?: Record<string, jest.Mock>;
}) {
  let svc!: typeof import("../subscription-service")["subscriptionService"];

  jest.isolateModules(() => {
    // Mock Supabase client
    jest.doMock("@/lib/supabase/service-role", () => ({
      getServiceRoleClient: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue(opts.supabaseChain),
        rpc: opts.rpc ?? makeRpc(),
      }),
    }));

    jest.doMock("@/lib/payment/tier-mapping", () => ({
      priceTiers: jest.fn().mockReturnValue(PRICE_TIERS),
    }));

    // Mock stripe-service
    const stripeDefaults: Record<string, jest.Mock> = {
      createCustomer: jest.fn().mockResolvedValue({ id: "cus_test" }),
      updateSubscription: jest.fn().mockResolvedValue({}),
      cancelSubscription: jest.fn(),
    };
    jest.doMock("@/lib/payment/stripe-service", () => ({
      stripeService: { ...stripeDefaults, ...(opts.mockStripeService ?? {}) },
      SUBSCRIPTION_PLANS: [],
    }));

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    svc = require("../subscription-service").subscriptionService;
  });

  return svc;
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const SUBSCRIPTION_ROW = {
  id: "sub-db-1",
  user_id: "user-1",
  stripe_subscription_id: "sub_stripe_1",
  stripe_price_id: "price_pro",
  status: "active",
  current_period_start: null,
  current_period_end: null,
  cancel_at_period_end: false,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function makeStripeSubscription(priceId = "price_pro") {
  return {
    id: "sub_stripe_1",
    status: "active" as const,
    cancel_at_period_end: false,
    metadata: { userId: "user-1" },
    latest_invoice: null,
    items: {
      data: [
        {
          price: { id: priceId },
          current_period_start: 1700000000,
          current_period_end: 1702678400,
        },
      ],
    },
  };
}

// ── A user's own changes: cancel and change plan ─────────────────────────────
//
// Each change is made in Stripe, then synced from Stripe through the same path
// as a webhook. The tier used to come from the price the user asked for,
// whatever the status; now the database derives it from what Stripe reports.

describe("SubscriptionService › a user's own plan changes", () => {
  const USER = "5b1e2c3d-4f5a-4b6c-8d7e-9f0a1b2c3d4e";
  const ROW = { ...SUBSCRIPTION_ROW, user_id: USER };
  type Svc = Awaited<ReturnType<typeof loadSvc>>;

  /** The subscription as Stripe holds it after the change. */
  function after(over: Record<string, unknown> = {}) {
    return { ...makeStripeSubscription("price_pro"), metadata: {}, ...over };
  }

  /**
   * .single() answers getUserSubscription, then the owner lookup: these
   * subscriptions predate the link, so their row names the owner.
   */
  function chainFor(found: typeof ROW | null = ROW) {
    return makeChain({
      singleResults: [
        found
          ? { data: found, error: null }
          : { data: null, error: { code: "PGRST116", message: "no rows" } },
        { data: ROW, error: null },
      ],
    });
  }

  it("a plan change writes the price Stripe then bills", async () => {
    const rpc = makeRpc({
      applied: { data: { ...ROW, stripe_price_id: "price_standard" }, error: null },
    });
    const updateSubscription = jest.fn().mockResolvedValue({});
    const getSubscription = jest.fn().mockResolvedValue(
      after({
        items: { data: [{ price: { id: "price_standard" }, current_period_start: 1, current_period_end: 2 }] },
      }),
    );
    const svc = await loadSvc({
      supabaseChain: chainFor(),
      rpc,
      mockStripeService: { updateSubscription, getSubscription },
    });

    const result = await svc.changeSubscriptionPlan(USER, "price_standard");

    expect(updateSubscription).toHaveBeenCalledWith("sub_stripe_1", "price_standard");
    expect(appliedArgs(rpc)).toEqual(
      expect.objectContaining({ p_user_id: USER, p_stripe_price_id: "price_standard", p_status: "active" }),
    );
    expect(result.stripePriceId).toBe("price_standard");
  });

  it("a plan change Stripe leaves unpaid is written as unpaid, not as the plan asked for", async () => {
    const rpc = makeRpc();
    const getSubscription = jest.fn().mockResolvedValue(
      after({ status: "unpaid", items: { data: [{ price: { id: "price_standard" } }] } }),
    );
    const svc = await loadSvc({ supabaseChain: chainFor(), rpc, mockStripeService: { getSubscription } });

    await svc.changeSubscriptionPlan(USER, "price_standard");

    expect(appliedArgs(rpc)).toEqual(
      expect.objectContaining({ p_status: "unpaid", p_stripe_price_id: "price_standard" }),
    );
  });

  it("a cancellation at period end is written as Stripe keeps it: active until the end", async () => {
    const rpc = makeRpc();
    const cancelSubscription = jest.fn().mockResolvedValue({});
    const getSubscription = jest.fn().mockResolvedValue(after({ cancel_at_period_end: true }));
    const svc = await loadSvc({
      supabaseChain: chainFor(),
      rpc,
      mockStripeService: { cancelSubscription, getSubscription },
    });

    await svc.cancelSubscription(USER);

    expect(cancelSubscription).toHaveBeenCalledWith("sub_stripe_1", false);
    expect(appliedArgs(rpc)).toEqual(
      expect.objectContaining({ p_user_id: USER, p_status: "active", p_cancel_at_period_end: true }),
    );
  });

  it("an immediate cancellation is written as canceled", async () => {
    const rpc = makeRpc();
    const cancelSubscription = jest.fn().mockResolvedValue({});
    const getSubscription = jest.fn().mockResolvedValue(after({ status: "canceled" }));
    const svc = await loadSvc({
      supabaseChain: chainFor(),
      rpc,
      mockStripeService: { cancelSubscription, getSubscription },
    });

    await svc.cancelSubscription(USER, true);

    expect(cancelSubscription).toHaveBeenCalledWith("sub_stripe_1", true);
    expect(appliedArgs(rpc)).toEqual(expect.objectContaining({ p_status: "canceled" }));
  });

  it("answers with the row as stored, which a later sync may already have written", async () => {
    const rpc = makeRpc({ applied: { data: { ...ROW, status: "canceled" }, error: null } });
    const getSubscription = jest.fn().mockResolvedValue(after({ cancel_at_period_end: true }));
    const svc = await loadSvc({ supabaseChain: chainFor(), rpc, mockStripeService: { getSubscription } });

    const result = await svc.cancelSubscription(USER);

    expect(result.status).toBe("canceled");
  });

  it("a change whose row vanished meanwhile (an account erasure) is an error", async () => {
    const chain = makeChain({
      singleResults: [
        { data: ROW, error: null },
        { data: null, error: { code: "PGRST116", message: "no rows" } },
      ],
    });
    const rpc = makeRpc();
    const getSubscription = jest.fn().mockResolvedValue(after());
    const svc = await loadSvc({ supabaseChain: chain, rpc, mockStripeService: { getSubscription } });

    await expect(svc.cancelSubscription(USER)).rejects.toThrow(
      "Subscription sub_stripe_1 has no Fynvita user",
    );
    expect(appliedArgs(rpc)).toBeUndefined();
  });

  it.each<[string, (svc: Svc) => Promise<unknown>]>([
    ["changeSubscriptionPlan", (svc) => svc.changeSubscriptionPlan(USER, "price_standard")],
    ["cancelSubscription", (svc) => svc.cancelSubscription(USER)],
  ])("%s refuses without an active subscription and leaves Stripe alone", async (_name, act) => {
    const rpc = makeRpc();
    const updateSubscription = jest.fn();
    const cancelSubscription = jest.fn();
    const svc = await loadSvc({
      supabaseChain: chainFor(null),
      rpc,
      mockStripeService: { updateSubscription, cancelSubscription },
    });

    await expect(act(svc)).rejects.toThrow("No active subscription found");
    expect(updateSubscription).not.toHaveBeenCalled();
    expect(cancelSubscription).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

// ── syncSubscriptionFromStripe: created, updated and deleted ─────────────────
//
// The fence and the entitlement rule live in apply_subscription_sync and are
// tested against the database: supabase/tests/subscription_sync_test.sql.
// These tests hold the application to its half: the token is taken before
// Stripe is read, and the write carries that token, Stripe's state and every
// price's tier.

describe("SubscriptionService › syncSubscriptionFromStripe", () => {
  const USER = "3f2c8a1e-9b7d-4c3a-8e21-5f6a7b8c9d0e";
  const OTHER = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

  function current(over: Record<string, unknown> = {}) {
    return {
      ...makeStripeSubscription("price_pro"),
      metadata: { kind: "plan", userId: USER, planId: "pro", interval: "month" },
      ...over,
    };
  }

  /** .single() answers the owner lookup; by default there is no row yet. */
  async function sync(opts: {
    subscription?: Record<string, unknown>;
    chain?: Chain;
    rpc?: jest.Mock;
  } = {}) {
    const chain =
      opts.chain ??
      makeChain({ singleResults: [{ data: null, error: { code: "PGRST116", message: "no rows" } }] });
    const rpc = opts.rpc ?? makeRpc();
    const getSubscription = jest.fn().mockResolvedValue(opts.subscription ?? current());
    const svc = await loadSvc({ supabaseChain: chain, rpc, mockStripeService: { getSubscription } });
    await svc.syncSubscriptionFromStripe("sub_stripe_1");
    return { chain, rpc, getSubscription };
  }

  it.each([
    ["two items", [{ price: { id: "price_pro" } }, { price: { id: "price_addon" } }], false],
    ["no items", [], false],
    ["more items than one page", [{ price: { id: "price_pro" } }], true],
  ])("refuses a subscription that bills %s, and writes nothing", async (_what, data, hasMore) => {
    const subscription = current({ items: { data, has_more: hasMore } });
    const rpc = makeRpc();
    const getSubscription = jest.fn().mockResolvedValue(subscription);
    const svc = await loadSvc({
      supabaseChain: makeChain({ singleResults: [{ data: null, error: { code: "PGRST116", message: "no rows" } }] }),
      rpc,
      mockStripeService: { getSubscription },
    });

    await expect(svc.syncSubscriptionFromStripe("sub_stripe_1")).rejects.toThrow(
      "a plan subscription bills exactly one",
    );
    expect(appliedArgs(rpc)).toBeUndefined();
  });

  it("takes a token, then reads Stripe, then writes what Stripe said with that token", async () => {
    const { rpc, getSubscription } = await sync();

    expect(rpc).toHaveBeenNthCalledWith(1, "next_subscription_sync_token");
    expect(getSubscription).toHaveBeenCalledWith("sub_stripe_1");
    expect(rpc).toHaveBeenNthCalledWith(2, "apply_subscription_sync", {
      p_sync_token: 41,
      p_user_id: USER,
      p_stripe_subscription_id: "sub_stripe_1",
      p_stripe_price_id: "price_pro",
      p_status: "active",
      p_current_period_start: new Date(1700000000 * 1000).toISOString(),
      p_current_period_end: new Date(1702678400 * 1000).toISOString(),
      p_cancel_at_period_end: false,
      p_price_tiers: PRICE_TIERS,
    });
    // A token taken after the read could be newer than a read that saw a
    // later state, and its stale write would win.
    const [tokenAt, applyAt] = rpc.mock.invocationCallOrder;
    expect(tokenAt).toBeLessThan(getSubscription.mock.invocationCallOrder[0]);
    expect(getSubscription.mock.invocationCallOrder[0]).toBeLessThan(applyAt);
  });

  it("stores no period when Stripe gives none", async () => {
    const { rpc } = await sync({
      subscription: current({ items: { data: [{ price: { id: "price_pro" } }] } }),
    });

    expect(appliedArgs(rpc)).toEqual(
      expect.objectContaining({ p_current_period_start: null, p_current_period_end: null }),
    );
  });

  it("writes for the user the link names; a row naming someone else is the database's to refuse", async () => {
    const chain = makeChain({
      singleResults: [{ data: { ...SUBSCRIPTION_ROW, user_id: OTHER }, error: null }],
    });

    const { rpc } = await sync({ chain });

    expect(appliedArgs(rpc)).toEqual(expect.objectContaining({ p_user_id: USER }));
  });

  it("finds the user of a subscription made before the link in its existing row", async () => {
    const chain = makeChain({
      singleResults: [{ data: { ...SUBSCRIPTION_ROW, user_id: USER }, error: null }],
    });

    const { rpc } = await sync({ subscription: current({ metadata: {} }), chain });

    expect(chain.eq).toHaveBeenCalledWith("stripe_subscription_id", "sub_stripe_1");
    expect(appliedArgs(rpc)).toEqual(expect.objectContaining({ p_user_id: USER }));
  });

  it("writes nothing for a subscription no user can be found for", async () => {
    const { rpc } = await sync({ subscription: current({ metadata: {} }) });

    expect(appliedArgs(rpc)).toBeUndefined();
  });

  it.each([
    "duplicate key value violates unique constraint",
    `apply_subscription_sync: subscription sub_stripe_1 belongs to user ${OTHER}, not ${USER}; ownership is not moved automatically`,
    "apply_subscription_sync: subscription sub_stripe_1 is active on price price_x, which maps to no tier",
  ])("throws when the database refuses the write, so Stripe retries (WBH-04): %s", async (message) => {
    const rpc = makeRpc({ applied: { data: null, error: { message } } });

    await expect(sync({ rpc })).rejects.toThrow(`Failed to save subscription: ${message}`);
  });

  it("throws without reading Stripe when no token can be had", async () => {
    const rpc = makeRpc({ token: { data: null, error: { message: "connection refused" } } });
    const getSubscription = jest.fn();
    const svc = await loadSvc({
      supabaseChain: makeChain(),
      rpc,
      mockStripeService: { getSubscription },
    });

    await expect(svc.syncSubscriptionFromStripe("sub_stripe_1")).rejects.toThrow(
      "Failed to start subscription sync: connection refused",
    );
    expect(getSubscription).not.toHaveBeenCalled();
  });

  it.each([["41"], [1.5], [null]])("refuses a token that is not an integer (%p)", async (token) => {
    const rpc = makeRpc({ token: { data: token, error: null } });

    await expect(sync({ rpc })).rejects.toThrow(
      `Subscription sync token is not an integer: ${String(token)}`,
    );
    expect(appliedArgs(rpc)).toBeUndefined();
  });
});


// ── syncPlanSubscriptions: the plan, current, before a renewal is judged ─────
//
// invoice.paid renews only the plan the profile is on, and webhooks lag behind
// Stripe: a Pro plan that ended there, its cancellation not delivered yet,
// would refuse a due Standard renewal. So every subscription of the user whose
// status can still change is read from Stripe first.

describe("SubscriptionService › syncPlanSubscriptions", () => {
  const USER = "3f2c8a1e-9b7d-4c3a-8e21-5f6a7b8c9d0e";

  /** The awaited query answers with the user's rows (makeChain's updateResult). */
  async function syncPlan(rows: { data: unknown; error: unknown }, rpc = makeRpc()) {
    const chain = makeChain({ updateResult: rows });
    const getSubscription = jest.fn((id: string) =>
      Promise.resolve({
        ...makeStripeSubscription("price_pro"),
        id,
        metadata: { kind: "plan", userId: USER, planId: "pro", interval: "month" },
      }),
    );
    const svc = await loadSvc({ supabaseChain: chain, rpc, mockStripeService: { getSubscription } });
    return { chain, rpc, getSubscription, run: () => svc.syncPlanSubscriptions(USER, "sub_invoice") };
  }

  const readFromStripe = (getSubscription: jest.Mock) =>
    getSubscription.mock.calls.map(([id]) => id as string).sort();

  it("reads every subscription of the user whose status can still change, and the invoice's, once each", async () => {
    const t = await syncPlan({
      data: [{ stripe_subscription_id: "sub_invoice" }, { stripe_subscription_id: "sub_pro_ended" }],
      error: null,
    });

    await t.run();

    expect(t.chain.eq).toHaveBeenCalledWith("user_id", USER);
    expect(t.chain.notIn).toHaveBeenCalledWith("status", ["canceled", "incomplete_expired"]);
    expect(readFromStripe(t.getSubscription)).toEqual(["sub_invoice", "sub_pro_ended"]);
    expect(t.rpc.mock.calls.filter(([name]) => name === "apply_subscription_sync")).toHaveLength(2);
  });

  it("reads the invoice's subscription even before its row exists", async () => {
    const t = await syncPlan({ data: [], error: null });

    await t.run();

    expect(readFromStripe(t.getSubscription)).toEqual(["sub_invoice"]);
  });

  it("returns the invoice's subscription as it was written", async () => {
    const rpc = jest.fn((name: string, args: Record<string, unknown>) =>
      name === "next_subscription_sync_token"
        ? Promise.resolve({ data: 41, error: null })
        : Promise.resolve({
            data: { ...SUBSCRIPTION_ROW, stripe_subscription_id: args.p_stripe_subscription_id, status: "incomplete" },
            error: null,
          }),
    );
    const t = await syncPlan({ data: [{ stripe_subscription_id: "sub_pro_ended" }], error: null }, rpc);

    const written = await t.run();

    expect(written).toMatchObject({ stripeSubscriptionId: "sub_invoice", status: "incomplete" });
  });

  it("throws when the user's subscriptions cannot be read, and reads nothing from Stripe", async () => {
    const t = await syncPlan({ data: null, error: { message: "statement timeout" } });

    await expect(t.run()).rejects.toThrow("Failed to read the user's subscriptions: statement timeout");
    expect(t.getSubscription).not.toHaveBeenCalled();
  });

  it("throws when one of them cannot be written, so Stripe retries the renewal", async () => {
    const rpc = makeRpc({
      applied: { data: null, error: { message: "apply_subscription_sync: no profile for user" } },
    });
    const t = await syncPlan({ data: [{ stripe_subscription_id: "sub_pro_ended" }], error: null }, rpc);

    await expect(t.run()).rejects.toThrow(
      "Failed to save subscription: apply_subscription_sync: no profile for user",
    );
  });
});

// ── ensureStripeCustomer (lazy customer for a first upgrade) ─────────────────

describe("ensureStripeCustomer", () => {
  const row = (stripe: string | null) => ({
    id: "u1",
    full_name: "Ada L",
    subscription_tier: "free",
    subscription_status: "active",
    stripe_customer_id: stripe,
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
  });

  it("returns the existing customer without calling Stripe", async () => {
    const createCustomer = jest.fn();
    const svc = await loadSvc({
      supabaseChain: makeChain({ singleResults: [{ data: row("cus_old"), error: null }] }),
      mockStripeService: { createCustomer },
    });
    await expect(svc.ensureStripeCustomer("u1", "a@x.com")).resolves.toBe("cus_old");
    expect(createCustomer).not.toHaveBeenCalled();
  });

  it("creates one idempotently and saves it only if still unset", async () => {
    const createCustomer = jest.fn().mockResolvedValue({ id: "cus_new" });
    const chain = makeChain({
      singleResults: [{ data: row(null), error: null }],
      updateResult: { data: [{ stripe_customer_id: "cus_new" }], error: null },
    });
    const svc = await loadSvc({ supabaseChain: chain, mockStripeService: { createCustomer } });

    await expect(svc.ensureStripeCustomer("u1", "a@x.com")).resolves.toBe("cus_new");
    expect(createCustomer).toHaveBeenCalledWith("a@x.com", "Ada L", { userId: "u1" }, {
      idempotencyKey: "fynvita-customer-u1",
    });
    expect(chain.is).toHaveBeenCalledWith("stripe_customer_id", null);
  });

  it("uses the winner's id when a concurrent request saved first", async () => {
    const createCustomer = jest.fn().mockResolvedValue({ id: "cus_mine" });
    const chain = makeChain({
      singleResults: [
        { data: row(null), error: null },
        { data: row("cus_winner"), error: null },
      ],
      updateResult: { data: [], error: null },
    });
    const svc = await loadSvc({ supabaseChain: chain, mockStripeService: { createCustomer } });
    await expect(svc.ensureStripeCustomer("u1", "a@x.com")).resolves.toBe("cus_winner");
  });

  it("refuses when there is no profile row to save the customer to", async () => {
    const createCustomer = jest.fn();
    const svc = await loadSvc({
      supabaseChain: makeChain({
        singleResults: [{ data: null, error: { code: "PGRST116", message: "no rows" } }],
      }),
      mockStripeService: { createCustomer },
    });
    await expect(svc.ensureStripeCustomer("u1", "a@x.com")).rejects.toThrow(/Profile not found/);
    expect(createCustomer).not.toHaveBeenCalled();
  });
});
