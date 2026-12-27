/** @jest-environment node */

/**
 * WBH-04: Webhook handler rethrow + idempotent side-effect ordering
 * WBH-01b: claim-after-success idempotency wired into handleWebhookEvent (FND-022)
 *
 * FND-014: handleInvoicePaid swallows errors → Stripe never retries
 * FND-015: handleInvoicePaymentFailed swallows errors → Stripe never retries
 * FND-022: no replay guard on handleWebhookEvent → duplicate side-effects on Stripe retry
 *
 * These tests target the private webhook handler methods via the public
 * handleWebhookEvent dispatcher. Every handler must THROW on downstream
 * failure so the route layer returns 4xx and Stripe retries.
 */

// ─── Module mocks (must be declared before imports) ──────────────────────────

const mockGetCustomer = jest.fn();
const mockSendPaymentSuccessEmail = jest.fn();
const mockSendPaymentFailedEmail = jest.fn();
const mockLoggerInfo = jest.fn();
const mockLoggerWarn = jest.fn();
const mockLoggerError = jest.fn();
const mockResetCreditsForTier = jest.fn();
const mockSupabaseFrom = jest.fn();
const mockSyncSubscriptionFromStripe = jest.fn();
const mockSyncPlanSubscriptions = jest.fn();
const mockIsWebhookEventProcessed = jest.fn();
const mockMarkWebhookEventProcessed = jest.fn();
const mockListLineItems = jest.fn();

// Mock Stripe constructor so the lazy getStripe() returns a usable instance.
// The `customers.retrieve` method on the instance is spied on separately
// after import via stripeService.getCustomer spy (see below). A plain
// constructor, not jest.fn: resetMocks (jest.config.js) strips a mock's
// implementation before every test, which would leave the client empty.
jest.mock("stripe", () =>
  function FakeStripe() {
    return {
      customers: { retrieve: jest.fn() },
      webhooks: { constructEvent: jest.fn() },
      invoices: { listLineItems: mockListLineItems },
    };
  },
);

jest.mock("@/lib/notifications/notification-service", () => ({
  notificationService: {
    sendPaymentSuccessEmail: mockSendPaymentSuccessEmail,
    sendPaymentFailedEmail: mockSendPaymentFailedEmail,
  },
}));

jest.mock("@/lib/monitoring/logger", () => ({
  logger: {
    info: mockLoggerInfo,
    warn: mockLoggerWarn,
    error: mockLoggerError,
  },
}));

jest.mock("@/lib/credits/credit-reset", () => ({
  resetCreditsForTier: mockResetCreditsForTier,
}));

jest.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: {
    from: mockSupabaseFrom,
  },
}));

jest.mock("@/lib/subscriptions/subscription-service", () => ({
  subscriptionService: {
    syncSubscriptionFromStripe: mockSyncSubscriptionFromStripe,
    syncPlanSubscriptions: mockSyncPlanSubscriptions,
  },
}));

jest.mock("@/lib/payment/webhook-idempotency", () => ({
  isWebhookEventProcessed: mockIsWebhookEventProcessed,
  markWebhookEventProcessed: mockMarkWebhookEventProcessed,
}));

// ─── Import under test (after mocks) ─────────────────────────────────────────

// stripe-service imports Stripe lazily; set the env var so getStripe() works
process.env.STRIPE_SECRET_KEY = "sk_test_fake";

import { stripeService } from "../stripe-service";
import type Stripe from "stripe";

// Spy on the public getCustomer method so all handlers can be tested without
// coupling to the Stripe SDK's Proxy-based lazy init internals.
let getCustomerSpy: jest.SpyInstance;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const USER = "3f2c8a1e-9b7d-4c3a-8e21-5f6a7b8c9d0e";

/** The period every invoice line bills unless a test says otherwise. */
const PERIOD_START = "2026-10-01T00:00:00.000Z";
const toSeconds = (iso: string) => Date.parse(iso) / 1000;

/** An invoice line: the period line, or a proration. */
function line(price: string, proration = false, periodStart = PERIOD_START) {
  return {
    period: {
      start: toSeconds(periodStart),
      end: toSeconds(periodStart) + 30 * 24 * 60 * 60,
    },
    parent: {
      type: "subscription_item_details",
      subscription_item_details: { proration, subscription: "sub_test_123" },
    },
    pricing: { type: "price_details", price_details: { price } },
  };
}

/**
 * A paid renewal of a Pro subscription bought through Checkout: Stripe copies
 * the link (subscription-link.ts) onto every invoice of the subscription.
 */
function makeInvoice(
  overrides: Omit<Partial<Stripe.Invoice>, "lines"> & {
    linkMetadata?: Record<string, string>;
    lines?: unknown[];
    /** More lines than the invoice carries: Stripe pages the rest. */
    linesHaveMore?: boolean;
  } = {},
): Stripe.Invoice {
  const { linkMetadata, lines, linesHaveMore, ...rest } = overrides;
  return {
    id: "in_test_123",
    object: "invoice",
    customer: "cus_test_123",
    amount_paid: 9999,
    amount_due: 9999,
    currency: "usd",
    parent: {
      type: "subscription_details",
      subscription_details: {
        subscription: "sub_test_123",
        metadata: linkMetadata ?? {
          kind: "plan",
          userId: USER,
          planId: "pro",
          interval: "month",
        },
      },
    },
    lines: { data: lines ?? [line("price_pro")], has_more: linesHaveMore ?? false },
    ...rest,
  } as unknown as Stripe.Invoice;
}

/** listLineItems: Stripe's auto-paginating list is an async iterable. */
async function* lineItems(lines: unknown[]) {
  yield* lines;
}

/** listLineItems when Stripe cannot be reached. */
function failingLineItems(error: Error): AsyncIterable<never> {
  return {
    [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(error) }),
  };
}

/**
 * Point the Supabase double at the right shape per table.
 *
 * handleInvoicePaid touches two tables: `subscriptions` (select→eq→single, to
 * resolve the user for the credit reset) and `payments` (upsert, the revenue
 * ledger). A single mockReturnValue can only model one of them, so tests that
 * care about the subscription lookup pass their own select mock here and get a
 * working ledger stub for free.
 */
function lookupReturning(result: { data: unknown; error: unknown }): jest.Mock {
  return jest.fn().mockReturnValue({
    eq: jest.fn().mockReturnValue({
      maybeSingle: jest.fn().mockResolvedValue(result),
    }),
  });
}

function wireSupabaseTables(mockSelect: jest.Mock): jest.Mock {
  const mockUpsert = jest.fn().mockResolvedValue({ error: null });
  mockSupabaseFrom.mockImplementation((table: string) =>
    table === "subscription_invoices" ? { upsert: mockUpsert } : { select: mockSelect },
  );
  return mockUpsert;
}

function makePaymentIntent(
  overrides: Partial<Stripe.PaymentIntent> = {},
): Stripe.PaymentIntent {
  return {
    id: "pi_test_123",
    object: "payment_intent",
    amount: 2999,
    currency: "usd",
    customer: "cus_test_123",
    metadata: {},
    last_payment_error: null,
    ...overrides,
  } as unknown as Stripe.PaymentIntent;
}

function makeSubscriptionEvent(
  type: Stripe.Event["type"],
  data: object,
): Stripe.Event {
  return {
    id: "evt_test_sub",
    type,
    data: { object: data },
  } as unknown as Stripe.Event;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("wbh-phase2: stripe-service webhook handlers", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Wire mockGetCustomer through the public method so the Proxy-based lazy
    // Stripe init does not need to be satisfied in every test.
    getCustomerSpy = jest
      .spyOn(stripeService, "getCustomer")
      .mockImplementation(mockGetCustomer);
    // Default: event not yet processed; mark succeeds.
    mockIsWebhookEventProcessed.mockResolvedValue(false);
    mockMarkWebhookEventProcessed.mockResolvedValue(undefined);
    // Default DB double. handleInvoicePaid now always writes the revenue
    // ledger, including for one-off invoices with no subscription, so `from()`
    // must return something usable even in tests that never opt into wiring it.
    wireSupabaseTables(lookupReturning({ data: null, error: null }));
  });

  afterEach(() => {
    getCustomerSpy.mockRestore();
  });

  // ── handleInvoicePaid ──────────────────────────────────────────────────────

  describe("handleInvoicePaid", () => {
    beforeEach(() => {
      mockGetCustomer.mockResolvedValue({
        id: "cus_test_123",
        email: "user@example.com",
        name: "Test User",
      });
      mockResetCreditsForTier.mockResolvedValue({
        outcome: "applied",
        newBalance: 15000,
      });
      // The invoice's subscription as the sync wrote it: paid, so entitled.
      mockSyncPlanSubscriptions.mockResolvedValue({ status: "active" });
      mockSendPaymentSuccessEmail.mockResolvedValue(undefined);
    });

    const paid = (invoice: Stripe.Invoice, id = "evt_1") =>
      stripeService.handleWebhookEvent({
        id,
        type: "invoice.paid",
        data: { object: invoice },
      } as unknown as Stripe.Event);

    it("renews the allowance of the plan billed, for the user the invoice names, then emails", async () => {
      await paid(makeInvoice());

      // Keyed by the invoice, so a redelivery cannot grant the allowance twice.
      expect(mockResetCreditsForTier).toHaveBeenCalledWith(
        USER,
        "pro",
        "in_test_123",
        PERIOD_START,
      );
      expect(mockSendPaymentSuccessEmail).toHaveBeenCalledWith(
        "user@example.com",
        "Test User",
        expect.any(Number),
        "in_test_123",
      );
    });

    it("brings the user's plan up to date before renewing, so the renewal is judged against it", async () => {
      // invoice.paid can arrive before its subscription's own events, or
      // before another plan's cancellation, and the database renews only the
      // plan the profile is on.
      await paid(makeInvoice());

      expect(mockSyncPlanSubscriptions).toHaveBeenCalledWith(USER, "sub_test_123");
      expect(mockSyncPlanSubscriptions.mock.invocationCallOrder[0]).toBeLessThan(
        mockResetCreditsForTier.mock.invocationCallOrder[0],
      );
      expect(mockSyncSubscriptionFromStripe).not.toHaveBeenCalled();
    });

    it("renews for the period the invoice billed", async () => {
      await paid(
        makeInvoice({ lines: [line("price_pro", false, "2026-11-15T00:00:00.000Z")] }),
      );

      expect(mockResetCreditsForTier).toHaveBeenCalledWith(
        USER,
        "pro",
        "in_test_123",
        "2026-11-15T00:00:00.000Z",
      );
    });

    it.each(["already_applied", "not_current_plan", "stale_period"] as const)(
      "acknowledges a renewal the database refused (%s), says why, and still emails",
      async (outcome) => {
        mockResetCreditsForTier.mockResolvedValue({ outcome, newBalance: 15000 });

        await paid(makeInvoice());

        expect(mockLoggerInfo).toHaveBeenCalledWith(
          "invoice.paid: allowance not renewed",
          expect.objectContaining({ invoiceId: "in_test_123", eventId: "evt_1", outcome }),
        );
        expect(mockSendPaymentSuccessEmail).toHaveBeenCalled();
        expect(mockMarkWebhookEventProcessed).toHaveBeenCalled();
      },
    );

    it.each(["incomplete", "unpaid", "paused"])(
      "retries a paid invoice whose subscription Stripe still reports as %s, rather than refuse it for good",
      async (status) => {
        // The payment has not reached the subscription yet; once it has, the
        // plan is the user's and the same invoice renews.
        mockSyncPlanSubscriptions.mockResolvedValue({ status });
        mockResetCreditsForTier.mockResolvedValue({ outcome: "not_current_plan", newBalance: null });

        await expect(paid(makeInvoice())).rejects.toThrow(
          `subscription sub_test_123 is still ${status} although this invoice is paid`,
        );

        expect(mockSendPaymentSuccessEmail).not.toHaveBeenCalled();
        expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
      },
    );

    it("acknowledges the plan refusal for a subscription that has ended", async () => {
      mockSyncPlanSubscriptions.mockResolvedValue({ status: "canceled" });
      mockResetCreditsForTier.mockResolvedValue({ outcome: "not_current_plan", newBalance: null });

      await paid(makeInvoice());

      expect(mockMarkWebhookEventProcessed).toHaveBeenCalled();
      expect(mockLoggerInfo).toHaveBeenCalledWith(
        "invoice.paid: allowance not renewed",
        expect.objectContaining({ outcome: "not_current_plan" }),
      );
    });

    it("says nothing extra about a renewal that applied", async () => {
      await paid(makeInvoice());

      expect(mockLoggerInfo).not.toHaveBeenCalledWith(
        "invoice.paid: allowance not renewed",
        expect.anything(),
      );
    });

    it("throws when the plan cannot be brought up to date, and renews nothing, so Stripe retries", async () => {
      mockSyncPlanSubscriptions.mockRejectedValue(
        new Error("Failed to save subscription: apply_subscription_sync: no profile for user"),
      );

      await expect(paid(makeInvoice())).rejects.toThrow(
        "Failed to save subscription: apply_subscription_sync: no profile for user",
      );
      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(mockSendPaymentSuccessEmail).not.toHaveBeenCalled();
      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
    });

    it("names the user from the invoice alone, before any subscription row exists", async () => {
      // invoice.paid can arrive before customer.subscription.created: the
      // link Stripe copied onto the invoice is enough. The row is still
      // consulted, to catch one that names someone else.
      const lookup = lookupReturning({ data: null, error: null });
      wireSupabaseTables(lookup);

      await paid(makeInvoice());

      expect(lookup).toHaveBeenCalledWith("user_id");
      expect(mockResetCreditsForTier).toHaveBeenCalledWith(USER, "pro", "in_test_123", PERIOD_START);
    });

    it("renews for the row's user when the row agrees with the link", async () => {
      wireSupabaseTables(lookupReturning({ data: { user_id: USER }, error: null }));

      await paid(makeInvoice());

      expect(mockResetCreditsForTier).toHaveBeenCalledWith(USER, "pro", "in_test_123", PERIOD_START);
    });

    it("records the revenue unattributed and renews nothing when the link and the row disagree", async () => {
      const OTHER = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
      const upsert = wireSupabaseTables(
        lookupReturning({ data: { user_id: OTHER }, error: null }),
      );

      await expect(paid(makeInvoice())).rejects.toThrow(
        `invoice.paid in_test_123: subscription sub_test_123 is linked to user ${USER} but recorded for user ${OTHER}; nothing is renewed until someone decides whose it is`,
      );
      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({ user_id: null, stripe_invoice_id: "in_test_123", amount_cents: 9999 }),
        expect.anything(),
      );
      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(mockSendPaymentSuccessEmail).not.toHaveBeenCalled();
    });

    it("reads a subscription Stripe sent expanded rather than as an ID", async () => {
      const upsert = wireSupabaseTables(lookupReturning({ data: null, error: null }));

      await paid(
        makeInvoice({
          parent: {
            type: "subscription_details",
            subscription_details: {
              subscription: { id: "sub_test_123" },
              metadata: { kind: "plan", userId: USER, planId: "pro", interval: "month" },
            },
          } as unknown as Stripe.Invoice["parent"],
        }),
      );

      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({ stripe_subscription_id: "sub_test_123" }),
        expect.anything(),
      );
      expect(mockResetCreditsForTier).toHaveBeenCalledWith(USER, "pro", "in_test_123", PERIOD_START);
    });

    it("finds the user of a subscription made before the link in its row", async () => {
      wireSupabaseTables(
        lookupReturning({ data: { user_id: "user_legacy" }, error: null }),
      );

      await paid(makeInvoice({ linkMetadata: {} }));

      expect(mockResetCreditsForTier).toHaveBeenCalledWith(
        "user_legacy",
        "pro",
        "in_test_123",
        PERIOD_START,
      );
    });

    it("throws when that lookup fails, rather than skipping the renewal for good", async () => {
      const upsert = wireSupabaseTables(
        lookupReturning({ data: null, error: { message: "connection reset" } }),
      );

      await expect(paid(makeInvoice({ linkMetadata: {} }))).rejects.toThrow(
        "Failed to look up subscription sub_test_123: connection reset",
      );
      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
      expect(mockSendPaymentSuccessEmail).not.toHaveBeenCalled();
    });

    it("renews the plan the invoice billed, not one remembered elsewhere", async () => {
      await paid(
        makeInvoice({
          lines: [line("price_pro", true), line("price_standard")],
        }),
      );

      expect(mockResetCreditsForTier).toHaveBeenCalledWith(
        USER,
        "standard",
        "in_test_123",
        PERIOD_START,
      );
    });

    it("throws on a period line without a price, rather than read it as no period line", async () => {
      const upsert = wireSupabaseTables(lookupReturning({ data: null, error: null }));
      const priceless = { ...line("price_pro"), pricing: { type: "price_details" } };

      await expect(paid(makeInvoice({ lines: [priceless] }))).rejects.toThrow(
        "invoice in_test_123: its period line carries no price",
      );

      expect(upsert).toHaveBeenCalled();
      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
    });

    it("renews nothing for an invoice of prorations alone", async () => {
      const upsert = wireSupabaseTables(lookupReturning({ data: null, error: null }));

      await paid(makeInvoice({ lines: [line("price_pro", true)] }));

      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(upsert).toHaveBeenCalled();
      expect(mockSendPaymentSuccessEmail).toHaveBeenCalled();
      expect(mockLoggerInfo).toHaveBeenCalledWith(
        "invoice.paid: no period line, allowance unchanged",
        expect.objectContaining({ invoiceId: "in_test_123" }),
      );
    });

    it("reads the rest of a long invoice before deciding it has no period line", async () => {
      // The invoice carries only its first page of lines. Every line on it is
      // a proration; the period line is on the next page.
      mockListLineItems.mockReturnValue(
        lineItems([line("price_pro", true), line("price_standard")]),
      );

      await paid(
        makeInvoice({
          lines: [line("price_pro", true), line("price_pro", true)],
          linesHaveMore: true,
        }),
      );

      expect(mockListLineItems).toHaveBeenCalledWith("in_test_123", { limit: 100 });
      expect(mockResetCreditsForTier).toHaveBeenCalledWith(USER, "standard", "in_test_123", PERIOD_START);
    });

    it("pages no further when the first page holds the period line", async () => {
      await paid(makeInvoice({ lines: [line("price_pro")], linesHaveMore: true }));

      expect(mockListLineItems).not.toHaveBeenCalled();
      expect(mockResetCreditsForTier).toHaveBeenCalledWith(USER, "pro", "in_test_123", PERIOD_START);
    });

    it("renews nothing when no page of a long invoice has a period line", async () => {
      mockListLineItems.mockReturnValue(lineItems([line("price_pro", true)]));

      await paid(makeInvoice({ lines: [line("price_pro", true)], linesHaveMore: true }));

      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(mockLoggerInfo).toHaveBeenCalledWith(
        "invoice.paid: no period line, allowance unchanged",
        expect.objectContaining({ invoiceId: "in_test_123" }),
      );
    });

    it("throws when the rest of the invoice cannot be read, so Stripe retries the renewal", async () => {
      mockListLineItems.mockReturnValue(failingLineItems(new Error("Stripe API unavailable")));

      await expect(
        paid(makeInvoice({ lines: [line("price_pro", true)], linesHaveMore: true })),
      ).rejects.toThrow("Stripe API unavailable");
      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
    });

    it("throws on a billed price the catalogue does not know, after recording the revenue (FND-018)", async () => {
      // This fell back to the free tier: a paying user renewed at 500 credits.
      const upsert = wireSupabaseTables(lookupReturning({ data: null, error: null }));

      await expect(
        paid(makeInvoice({ lines: [line("price_unknown_xyz")] })),
      ).rejects.toThrow('Unknown Stripe price ID "price_unknown_xyz"');

      expect(upsert).toHaveBeenCalled();
      expect(mockSyncPlanSubscriptions).not.toHaveBeenCalled();
      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(mockSendPaymentSuccessEmail).not.toHaveBeenCalled();
    });

    it("reports an error and renews nothing for a subscription no user can be found for", async () => {
      const upsert = wireSupabaseTables(lookupReturning({ data: null, error: null }));

      await paid(makeInvoice({ linkMetadata: {} }));

      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({ user_id: null, stripe_subscription_id: "sub_test_123" }),
        expect.anything(),
      );
      expect(mockLoggerError).toHaveBeenCalledWith(
        "invoice.paid: subscription has no Fynvita user",
        undefined,
        expect.objectContaining({ subscriptionId: "sub_test_123" }),
      );
    });

    it("renews nothing for an invoice with no subscription", async () => {
      await paid(makeInvoice({ parent: null as unknown as undefined }));

      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
      expect(mockSendPaymentSuccessEmail).toHaveBeenCalled();
    });

    it("skips the email when the customer has no email address", async () => {
      mockGetCustomer.mockResolvedValue({
        id: "cus_test_123",
        email: null,
        name: "No Email User",
      });

      await paid(makeInvoice());

      expect(mockSendPaymentSuccessEmail).not.toHaveBeenCalled();
      expect(mockResetCreditsForTier).toHaveBeenCalled();
    });

    it("throws when getCustomer fails (FND-014: was silently swallowed)", async () => {
      mockGetCustomer.mockRejectedValue(new Error("Stripe network error"));

      await expect(paid(makeInvoice(), "evt_4")).rejects.toThrow(
        "Stripe network error",
      );
      expect(mockSendPaymentSuccessEmail).not.toHaveBeenCalled();
    });

    it("throws when the renewal fails, and sends no email (ordering)", async () => {
      // The retry renews again (keyed, so at most once) and only then emails.
      mockResetCreditsForTier.mockRejectedValue(new Error("DB connection timeout"));

      await expect(paid(makeInvoice(), "evt_5")).rejects.toThrow(
        "DB connection timeout",
      );
      expect(mockSendPaymentSuccessEmail).not.toHaveBeenCalled();
    });

    it("throws when sendPaymentSuccessEmail fails (FND-014: was silently swallowed)", async () => {
      mockSendPaymentSuccessEmail.mockRejectedValue(new Error("Resend API down"));

      await expect(paid(makeInvoice(), "evt_6")).rejects.toThrow(
        "Resend API down",
      );
      expect(mockResetCreditsForTier).toHaveBeenCalled();
    });

    it("logs the error with event ID and type before rethrowing", async () => {
      mockGetCustomer.mockRejectedValue(new Error("network timeout"));

      await expect(paid(makeInvoice(), "evt_log_test")).rejects.toThrow();

      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.stringContaining("invoice.paid"),
        expect.any(Error),
        expect.objectContaining({ eventId: "evt_log_test" }),
      );
    });

    it("resolves without calling getCustomer when invoice has no customer (customerless skip)", async () => {
      await paid(
        makeInvoice({ customer: null as unknown as string }),
        "evt_paid_no_cust",
      );

      expect(getCustomerSpy).not.toHaveBeenCalled();
      expect(mockLoggerWarn).toHaveBeenCalledWith(
        expect.stringContaining("no customerId"),
        expect.objectContaining({ invoiceId: "in_test_123", eventId: "evt_paid_no_cust" }),
      );
    });
  });

  // ── Revenue ledger (payments table) ───────────────────────────────────────
  //
  // Before this suite existed, NOTHING in the codebase recorded a payment.
  // handleInvoicePaid touched only `subscriptions` (credit-allowance reset), so
  // every paid invoice left no financial record. /api/admin/metrics then read a
  // `payments` table that no migration created, and collapsed the resulting
  // PostgREST error to `|| 0` — making admin revenue structurally incapable of
  // being non-zero.
  //
  // See supabase/migrations/20260731000020_payments_revenue_ledger.sql.

  describe("handleInvoicePaid: revenue ledger", () => {
    function wireLedger(
      upsertResult: { error: { message: string } | null } = { error: null },
    ) {
      const mockUpsert = jest.fn().mockResolvedValue(upsertResult);
      mockSupabaseFrom.mockImplementation((table: string) =>
        table === "subscription_invoices"
          ? { upsert: mockUpsert }
          : { select: lookupReturning({ data: null, error: null }) },
      );
      return mockUpsert;
    }

    beforeEach(() => {
      mockGetCustomer.mockResolvedValue({
        id: "cus_test_123",
        email: "user@example.com",
        name: "Test User",
      });
      mockResetCreditsForTier.mockResolvedValue({ outcome: "applied", newBalance: 15000 });
      mockSendPaymentSuccessEmail.mockResolvedValue(undefined);
    });

    it("records the payment in the revenue ledger", async () => {
      const mockUpsert = wireLedger();

      await stripeService.handleWebhookEvent({
        id: "evt_ledger_1",
        type: "invoice.paid",
        data: { object: makeInvoice() },
      } as unknown as Stripe.Event);

      expect(mockSupabaseFrom).toHaveBeenCalledWith("subscription_invoices");
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          stripe_invoice_id: "in_test_123",
          stripe_customer_id: "cus_test_123",
          stripe_subscription_id: "sub_test_123",
          stripe_event_id: "evt_ledger_1",
          user_id: USER,
          currency: "usd",
        }),
        expect.objectContaining({
          onConflict: "stripe_invoice_id",
          ignoreDuplicates: true,
        }),
      );
    });

    it("stores amount_paid verbatim as integer cents, with no unit conversion", async () => {
      // Regression guard for the dollar/cent bug class that has already shipped
      // twice on live money paths (FND-024 payout, B1 calculateFees). Stripe
      // sends MINOR UNITS; 9999 must land as 9999, never 99.99 and never
      // 999900.
      const mockUpsert = wireLedger();

      await stripeService.handleWebhookEvent({
        id: "evt_ledger_units",
        type: "invoice.paid",
        data: { object: makeInvoice({ amount_paid: 9999 }) },
      } as unknown as Stripe.Event);

      const row = mockUpsert.mock.calls[0][0] as { amount_cents: number };
      expect(row.amount_cents).toBe(9999);
      expect(Number.isInteger(row.amount_cents)).toBe(true);
    });

    it("throws when the ledger write fails so Stripe retries", async () => {
      // A payment that Stripe took but we failed to record must NOT return 2xx.
      // Swallowing here would lose the revenue record permanently.
      wireLedger({ error: { message: "relation payments does not exist" } });

      await expect(
        stripeService.handleWebhookEvent({
          id: "evt_ledger_fail",
          type: "invoice.paid",
          data: { object: makeInvoice() },
        } as unknown as Stripe.Event),
      ).rejects.toThrow(/payments/i);
      // Revenue is recorded first: nothing after it has run.
      expect(mockResetCreditsForTier).not.toHaveBeenCalled();
    });

    it("records the revenue, brings the plan up to date, renews the allowance, then emails", async () => {
      // The handler's documented order. Revenue first: a price the catalogue
      // does not know throws in the renewal and must not cost the record. The
      // plan before the renewal, which is judged against it. Email last: a
      // retry must not send it twice.
      const order: string[] = [];
      const mockUpsert = jest.fn().mockImplementation(async () => {
        order.push("ledger");
        return { error: null };
      });
      mockSupabaseFrom.mockImplementation((table: string) =>
        table === "subscription_invoices"
          ? { upsert: mockUpsert }
          : { select: lookupReturning({ data: null, error: null }) },
      );
      mockSyncPlanSubscriptions.mockImplementation(async () => {
        order.push("sync");
      });
      mockResetCreditsForTier.mockImplementation(async () => {
        order.push("renewal");
        return { outcome: "applied", newBalance: 15000 };
      });
      mockSendPaymentSuccessEmail.mockImplementation(async () => {
        order.push("email");
      });

      await stripeService.handleWebhookEvent({
        id: "evt_ledger_order",
        type: "invoice.paid",
        data: { object: makeInvoice() },
      } as unknown as Stripe.Event);

      expect(order).toEqual(["ledger", "sync", "renewal", "email"]);
    });

    it("still records the payment when the invoice has no subscription", async () => {
      // A one-off invoice has no subscription to resolve a user from. The
      // payment is money the business received either way — record it
      // unattributed rather than dropping it.
      const mockUpsert = jest.fn().mockResolvedValue({ error: null });
      mockSupabaseFrom.mockImplementation((table: string) => {
        if (table === "subscription_invoices") return { upsert: mockUpsert };
        return { select: jest.fn() };
      });

      await stripeService.handleWebhookEvent({
        id: "evt_ledger_oneoff",
        type: "invoice.paid",
        data: {
          object: makeInvoice({ parent: null as unknown as undefined }),
        },
      } as unknown as Stripe.Event);

      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          stripe_invoice_id: "in_test_123",
          user_id: null,
          stripe_subscription_id: null,
        }),
        expect.anything(),
      );
    });
  });

  // ── handleInvoicePaymentFailed ─────────────────────────────────────────────

  describe("handleInvoicePaymentFailed", () => {
    it("succeeds: logs the failure and sends the failure email", async () => {
      mockGetCustomer.mockResolvedValue({
        id: "cus_test_123",
        email: "user@example.com",
        name: "Test User",
      });
      mockSendPaymentFailedEmail.mockResolvedValue(undefined);

      await stripeService.handleWebhookEvent({
        id: "evt_7",
        type: "invoice.payment_failed",
        data: { object: makeInvoice() },
      } as unknown as Stripe.Event);

      expect(mockSendPaymentFailedEmail).toHaveBeenCalledWith(
        "user@example.com",
        expect.any(Number),
        expect.stringContaining("in_test_123"),
      );
      expect(mockLoggerWarn).toHaveBeenCalled();
    });

    it("succeeds: skips email when customer has no email", async () => {
      mockGetCustomer.mockResolvedValue({
        id: "cus_test_123",
        email: null,
        name: "No Email",
      });

      await stripeService.handleWebhookEvent({
        id: "evt_8",
        type: "invoice.payment_failed",
        data: { object: makeInvoice() },
      } as unknown as Stripe.Event);

      expect(mockSendPaymentFailedEmail).not.toHaveBeenCalled();
    });

    it("throws when getCustomer fails (FND-015: was silently swallowed)", async () => {
      mockGetCustomer.mockRejectedValue(new Error("Stripe API error"));

      await expect(
        stripeService.handleWebhookEvent({
          id: "evt_9",
          type: "invoice.payment_failed",
          data: { object: makeInvoice() },
        } as unknown as Stripe.Event),
      ).rejects.toThrow("Stripe API error");
    });

    it("throws when sendPaymentFailedEmail fails (FND-015: was silently swallowed)", async () => {
      mockGetCustomer.mockResolvedValue({
        id: "cus_test_123",
        email: "user@example.com",
        name: "Test User",
      });
      mockSendPaymentFailedEmail.mockRejectedValue(
        new Error("email service unavailable"),
      );

      await expect(
        stripeService.handleWebhookEvent({
          id: "evt_10",
          type: "invoice.payment_failed",
          data: { object: makeInvoice() },
        } as unknown as Stripe.Event),
      ).rejects.toThrow("email service unavailable");
    });

    it("logs error with event ID and type before rethrowing", async () => {
      mockGetCustomer.mockRejectedValue(new Error("Stripe API error"));

      await expect(
        stripeService.handleWebhookEvent({
          id: "evt_log_fail",
          type: "invoice.payment_failed",
          data: { object: makeInvoice() },
        } as unknown as Stripe.Event),
      ).rejects.toThrow();

      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.stringContaining("invoice.payment_failed"),
        expect.any(Error),
        expect.objectContaining({ eventId: "evt_log_fail" }),
      );
    });

    it("resolves without calling getCustomer when invoice has no customer (customerless skip)", async () => {
      const invoice = makeInvoice({ customer: null as unknown as string });

      await stripeService.handleWebhookEvent({
        id: "evt_failed_no_cust",
        type: "invoice.payment_failed",
        data: { object: invoice },
      } as unknown as Stripe.Event);

      expect(getCustomerSpy).not.toHaveBeenCalled();
      expect(mockLoggerWarn).toHaveBeenCalledWith(
        expect.stringContaining("no customerId"),
        expect.objectContaining({ invoiceId: "in_test_123", eventId: "evt_failed_no_cust" }),
      );
    });
  });

  // ── handlePaymentIntentFailed ──────────────────────────────────────────────

  describe("handlePaymentIntentFailed", () => {
    it("succeeds: logs the payment intent failure", async () => {
      const pi = makePaymentIntent({
        last_payment_error: { message: "card declined" } as unknown as Stripe.PaymentIntent["last_payment_error"],
      });

      await stripeService.handleWebhookEvent({
        id: "evt_11",
        type: "payment_intent.payment_failed",
        data: { object: pi },
      } as unknown as Stripe.Event);

      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.stringContaining("Payment intent failed"),
        expect.any(Error),
        expect.objectContaining({ paymentIntentId: "pi_test_123" }),
      );
    });

    it("throws when the logger import itself throws (was silently swallowed)", async () => {
      // Simulate a secondary logger failure by making logger.error throw.
      // The outer catch used to silently swallow this — it must now rethrow.
      mockLoggerError.mockImplementation(() => {
        throw new Error("logger failure");
      });

      await expect(
        stripeService.handleWebhookEvent({
          id: "evt_12",
          type: "payment_intent.payment_failed",
          data: { object: makePaymentIntent() },
        } as unknown as Stripe.Event),
      ).rejects.toThrow("logger failure");
    });
  });

  // ── subscription handlers ──────────────────────────────────────────────────

  describe("subscription events (one sync from Stripe's current state)", () => {
    it.each([
      "customer.subscription.created",
      "customer.subscription.updated",
      "customer.subscription.deleted",
      "customer.subscription.paused",
      "customer.subscription.resumed",
    ] as const)(
      "%s syncs the subscription it names, by ID",
      async (type) => {
        mockSyncSubscriptionFromStripe.mockResolvedValue(undefined);

        await stripeService.handleWebhookEvent(
          makeSubscriptionEvent(type, {
            id: "sub_1",
            status: "incomplete", // the event's copy is not what gets written
            items: { data: [{ price: { id: "price_pro" } }] },
          }),
        );

        expect(mockSyncSubscriptionFromStripe).toHaveBeenCalledTimes(1);
        expect(mockSyncSubscriptionFromStripe).toHaveBeenCalledWith("sub_1");
        expect(mockMarkWebhookEventProcessed).toHaveBeenCalledWith(
          "stripe",
          "evt_test_sub",
        );
      },
    );

    it("throws when the sync fails, and leaves the event unmarked so Stripe retries", async () => {
      mockSyncSubscriptionFromStripe.mockRejectedValue(new Error("DB insert error"));

      await expect(
        stripeService.handleWebhookEvent(
          makeSubscriptionEvent("customer.subscription.updated", { id: "sub_3" }),
        ),
      ).rejects.toThrow("DB insert error");
      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
    });
  });

  // ── WBH-01b: claim-after-success idempotency (FND-022) ────────────────────

  describe("wbh-phase2: webhook idempotency (FND-022)", () => {
    function makeCheckoutEvent(eventId: string): Stripe.Event {
      return {
        id: eventId,
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_test_abc",
            object: "checkout.session",
            customer: "cus_test_123",
            subscription: "sub_test_new",
            mode: "subscription",
          },
        },
      } as unknown as Stripe.Event;
    }

    it("replay: same event delivered 100 times → side-effect runs exactly once", async () => {
      // First delivery: not processed → runs handler → marks
      // Deliveries 2–100: already processed → no-op
      mockIsWebhookEventProcessed
        .mockResolvedValueOnce(false) // delivery 1 → run handler
        .mockResolvedValue(true); // deliveries 2–100 → skip

      const event = makeCheckoutEvent("evt_idempotency_replay");

      for (let i = 0; i < 100; i++) {
        await stripeService.handleWebhookEvent(event);
      }

      // isWebhookEventProcessed called 100 times
      expect(mockIsWebhookEventProcessed).toHaveBeenCalledTimes(100);
      expect(mockIsWebhookEventProcessed).toHaveBeenCalledWith("stripe", "evt_idempotency_replay");

      // markWebhookEventProcessed called ONCE — only after the first successful dispatch
      expect(mockMarkWebhookEventProcessed).toHaveBeenCalledTimes(1);
      expect(mockMarkWebhookEventProcessed).toHaveBeenCalledWith("stripe", "evt_idempotency_replay");

      // The logger was called with checkout info exactly once (first delivery only)
      expect(mockLoggerInfo).toHaveBeenCalledTimes(1);
    });

    it("lost-event guard: handler throws on delivery 1 → sentinel NOT marked → delivery 2 succeeds", async () => {
      // This test PROVES claim-after-success semantics. A claim-BEFORE-dispatch design
      // would mark the sentinel before the handler runs, causing delivery 2 to skip the
      // handler permanently — losing the event. This test must FAIL if the implementation
      // marks before dispatch.
      //
      // Delivery 1: not processed, handler throws → sentinel must NOT be marked
      // Delivery 2: not processed (sentinel was never marked), handler succeeds → sentinel marked

      // Both deliveries start as "not processed" because delivery 1 never marked it.
      mockIsWebhookEventProcessed.mockResolvedValue(false);

      // Delivery 1: handler will throw (simulated via loggerInfo, which is called inside
      // handleCheckoutSessionCompleted — we make it throw on first call only)
      mockLoggerInfo
        .mockImplementationOnce(() => {
          throw new Error("transient failure on delivery 1");
        })
        .mockResolvedValue(undefined);

      const event = makeCheckoutEvent("evt_lost_event_guard");

      // Delivery 1: should throw and NOT mark sentinel
      await expect(stripeService.handleWebhookEvent(event)).rejects.toThrow(
        "transient failure on delivery 1",
      );

      // Sentinel must NOT have been marked because the handler threw
      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();

      // Delivery 2: not processed (sentinel never set) → handler runs and succeeds
      await stripeService.handleWebhookEvent(event);

      // Now the sentinel is marked after successful delivery
      expect(mockMarkWebhookEventProcessed).toHaveBeenCalledTimes(1);
      expect(mockMarkWebhookEventProcessed).toHaveBeenCalledWith("stripe", "evt_lost_event_guard");
    });

    it("returns immediately (no dispatch) when event is already processed", async () => {
      mockIsWebhookEventProcessed.mockResolvedValue(true);

      const event = makeCheckoutEvent("evt_already_done");
      await stripeService.handleWebhookEvent(event);

      // No side-effects: not marked again, no handler work
      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
      expect(mockLoggerInfo).not.toHaveBeenCalled();
    });

    it("isWebhookEventProcessed check uses provider='stripe' and the event.id", async () => {
      mockIsWebhookEventProcessed.mockResolvedValue(true);

      await stripeService.handleWebhookEvent(makeCheckoutEvent("evt_check_args"));

      expect(mockIsWebhookEventProcessed).toHaveBeenCalledWith("stripe", "evt_check_args");
    });

    it("propagates throw from isWebhookEventProcessed (ambiguous check → route 400 → retry)", async () => {
      mockIsWebhookEventProcessed.mockRejectedValue(
        new Error("RPC is_webhook_event_processed failed"),
      );

      await expect(
        stripeService.handleWebhookEvent(makeCheckoutEvent("evt_check_fails")),
      ).rejects.toThrow("RPC is_webhook_event_processed failed");

      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
    });

    it("propagates throw from markWebhookEventProcessed (sentinel write fail → route 400 → retry)", async () => {
      mockIsWebhookEventProcessed.mockResolvedValue(false);
      mockMarkWebhookEventProcessed.mockRejectedValue(
        new Error("RPC mark_webhook_event_processed failed"),
      );

      await expect(
        stripeService.handleWebhookEvent(makeCheckoutEvent("evt_mark_fails")),
      ).rejects.toThrow("RPC mark_webhook_event_processed failed");
    });

    it("default branch: unhandled event type resolves without throwing and does NOT mark sentinel", async () => {
      // Covers the default: return; branch. An unknown Stripe event type must not
      // be marked as processed — a handler added later must be able to receive a
      // manual Stripe dashboard replay of the event.
      const unhandledEvent = {
        id: "evt_unhandled_radar",
        type: "radar.early_fraud_warning.created",
        data: { object: {} },
      } as unknown as Stripe.Event;

      await expect(
        stripeService.handleWebhookEvent(unhandledEvent),
      ).resolves.toBeUndefined();

      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
    });
  });

  // ── checkout.session.completed ────────────────────────────────────────────

  describe("wbh-phase2: checkout.session.completed handler", () => {
    function makeCheckoutSessionEvent(overrides: Record<string, unknown> = {}): Stripe.Event {
      return {
        id: "evt_checkout_1",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_live_abc",
            object: "checkout.session",
            customer: "cus_checkout_123",
            subscription: "sub_new_123",
            mode: "subscription",
            ...overrides,
          },
        },
      } as unknown as Stripe.Event;
    }

    it("succeeds: logs the completed checkout session with structured context", async () => {
      await stripeService.handleWebhookEvent(makeCheckoutSessionEvent());

      expect(mockLoggerInfo).toHaveBeenCalledWith(
        expect.stringContaining("checkout.session.completed"),
        expect.objectContaining({
          sessionId: "cs_live_abc",
          customerId: "cus_checkout_123",
          subscriptionId: "sub_new_123",
          mode: "subscription",
        }),
      );
      expect(mockMarkWebhookEventProcessed).toHaveBeenCalledWith("stripe", "evt_checkout_1");
    });

    it("succeeds: handles session with no subscription (one-time payment mode)", async () => {
      await stripeService.handleWebhookEvent(
        makeCheckoutSessionEvent({ subscription: null, mode: "payment" }),
      );

      expect(mockLoggerInfo).toHaveBeenCalledWith(
        expect.stringContaining("checkout.session.completed"),
        expect.objectContaining({
          sessionId: "cs_live_abc",
          mode: "payment",
        }),
      );
    });

    it("throws when handler throws → sentinel NOT marked", async () => {
      // Make the logger throw to simulate a handler failure
      mockLoggerInfo.mockImplementationOnce(() => {
        throw new Error("handler failure");
      });

      await expect(
        stripeService.handleWebhookEvent(makeCheckoutSessionEvent()),
      ).rejects.toThrow("handler failure");

      // Claim-after-success: sentinel not marked when handler threw
      expect(mockMarkWebhookEventProcessed).not.toHaveBeenCalled();
    });
  });
});
