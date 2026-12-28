/**
 * Billing, credits, notification preferences, connected accounts, transaction
 * rules and the settings list, through the real stores and adapters down to
 * the request each sends. Only the HTTP client is mocked.
 */
import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPut = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
jest.mock("../../services/api/client", () => {
  const client = {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPut(...a),
    patch: (...a: unknown[]) => mockPatch(...a),
    delete: (...a: unknown[]) => mockDelete(...a),
  };
  return { __esModule: true, default: client, api: client };
});
const mockSignOut = jest.fn();
jest.mock("../../services/supabase", () => ({
  supabase: {},
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: (...a: unknown[]) => mockSignOut(...a),
  getCurrentUser: jest.fn(),
}));
const mockOpen = jest.fn();
jest.mock("../../utils/openExternalUrl", () => ({
  openExternalUrl: (...a: unknown[]) => mockOpen(...a),
}));
// The real one opens a browser and polls.
jest.mock("../../components/PlaidHostedLink", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    PlaidHostedLink: (props: Record<string, unknown>) => (
      <Text testID="plaid" {...props}>
        Plaid
      </Text>
    ),
  };
});

import BillingScreen from "../../../app/settings/billing";
import ConnectedAccountsScreen from "../../../app/settings/connected-accounts";
import CreditsScreen from "../../../app/settings/credits";
import SettingsScreen from "../../../app/settings/index";
import NotificationPreferencesScreen from "../../../app/settings/notification-preferences";
import TransactionRulesScreen from "../../../app/settings/transaction-rules";
import { useAuthStore } from "../../store/authStore";
import { useCreditBalanceStore } from "../../store/creditBalanceStore";

const FAILED = { success: false, error: { code: "HTTP_500", message: "raw server text" } };
const ok = (data: unknown) => ({ success: true, data });

let alert: jest.SpyInstance;
const lastAlert = () => alert.mock.calls[alert.mock.calls.length - 1];
/** Presses a button of the last Alert. */
const choose = (text: string) =>
  act(async () =>
    lastAlert()[2]
      .find((b: { text: string }) => b.text === text)
      .onPress(),
  );
const state = (name: string | RegExp) =>
  screen.getByLabelText(name).props.accessibilityState;

beforeEach(() => {
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  mockOpen.mockResolvedValue(true);
  useCreditBalanceStore.getState().resetStore();
  useAuthStore.setState({
    user: {
      id: "user-1",
      email: "ada@example.com",
      name: "Ada",
      subscription_tier: "free",
      created_at: "",
      updated_at: "",
    },
    isAuthenticated: true,
  });
});

describe("billing", () => {
  const billing = (over: Record<string, unknown> = {}) =>
    ok({
      plans: [
        { id: "free", name: "Free", price: 0, interval: "month" },
        { id: "pro", name: "Pro", price: 99.99, interval: "month" },
      ],
      subscription: { planId: "free", status: "active", cancelAtPeriodEnd: false },
      paymentMethods: [],
      invoices: [],
      ...over,
    });

  it("shows a Free account with no card, no payments and no renewal date", async () => {
    mockGet.mockResolvedValue(billing());
    render(<BillingScreen />);
    expect(screen.getByText(/Loading your billing/)).toBeTruthy();
    expect(await screen.findByText("Free plan")).toBeTruthy();
    expect(screen.getByText("No card on file.")).toBeTruthy();
    expect(screen.getByText("No payments yet.")).toBeTruthy();
    expect(screen.queryByText(/Renews|Invalid|Cancelled/)).toBeNull();
    expect(screen.queryByText(/Add Payment Method|Set as Default|Remove/)).toBeNull();

    fireEvent.press(screen.getByText("Manage plan"));
    expect(router.push).toHaveBeenCalledWith("/billing/subscription");
  });

  it("shows what Stripe holds, each invoice under its own status", async () => {
    mockGet.mockResolvedValue(
      billing({
        subscription: {
          planId: "pro",
          status: "active",
          currentPeriodEnd: "2027-02-15T00:00:00.000Z",
          cancelAtPeriodEnd: false,
        },
        paymentMethods: [
          { id: "pm_1", brand: "visa", last4: "1881", expMonth: 4, expYear: 2029, isDefault: true },
          { id: "pm_2", brand: "amex", last4: "0005", isDefault: false },
        ],
        invoices: [
          { id: "in_1", created: "2026-12-15T00:00:00.000Z", amount: 99.99, status: "paid", pdfUrl: "https://pay.stripe.com/1" },
          { id: "in_2", created: "2026-11-15T00:00:00.000Z", amount: 99.99, status: "open" },
          { id: "in_3", created: "nonsense", amount: 99.99, status: "uncollectible" },
        ],
      }),
    );
    render(<BillingScreen />);
    expect(await screen.findByText("Pro plan")).toBeTruthy();
    expect(screen.getByText("Renews on Feb 15, 2027")).toBeTruthy();
    expect(screen.getAllByText(/^Expires/)).toHaveLength(1);
    expect(screen.getByText(/Paid/)).toBeTruthy();
    expect(screen.getByText(/Pending/)).toBeTruthy();
    expect(screen.getByText(/Not paid/)).toBeTruthy();
    expect(screen.getByText("Date not available")).toBeTruthy();

    const link = screen.getByRole("link", { name: "Open invoice, Dec 15, 2026" });
    await act(async () => fireEvent.press(link));
    expect(mockOpen).toHaveBeenCalledWith("https://pay.stripe.com/1");
    expect(alert).not.toHaveBeenCalled();

    mockOpen.mockRejectedValueOnce(new Error("no browser"));
    await act(async () => fireEvent.press(link));
    expect(lastAlert()[0]).toBe("Could not open the invoice");
  });

  it("says when a cancelled plan ends, and does not name a plan it cannot", async () => {
    mockGet.mockResolvedValue(
      billing({
        subscription: {
          planId: "mystery",
          status: "active",
          currentPeriodEnd: "2027-02-15T00:00:00.000Z",
          cancelAtPeriodEnd: true,
        },
      }),
    );
    render(<BillingScreen />);
    expect(await screen.findByText("Plan name not available")).toBeTruthy();
    expect(screen.getByText("Cancelled. You keep access until Feb 15, 2027.")).toBeTruthy();
  });

  it("does not read a failed load as Free or as no card, and retries", async () => {
    mockGet.mockResolvedValueOnce(FAILED).mockResolvedValueOnce(billing());
    render(<BillingScreen />);
    expect(await screen.findByText("We could not load your billing details.")).toBeTruthy();
    expect(screen.queryByText(/Free|No card|No payments/)).toBeNull();
    fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByText("Free plan")).toBeTruthy();
  });
});

describe("credits", () => {
  const balance = (over: Record<string, unknown> = {}) =>
    ok({
      balance: {
        creditBalance: 4200,
        subscriptionAllowance: 5000,
        purchasedCredits: 0,
        usedThisPeriod: 800,
        periodEnd: "2027-01-31T12:00:00.000Z",
        ...over,
      },
      usage: { thisMonth: 800, total: 9000 },
    });
  const tx = (id: string, over: Record<string, unknown>) => ({
    id,
    actionType: "chat_message",
    creditsConsumed: 0,
    creditsAdded: 0,
    balanceAfter: 0,
    createdAt: "2026-12-01T12:00:00.000Z",
    metadata: {},
    ...over,
  });
  const serve = (b: unknown, h: unknown) =>
    mockGet.mockImplementation((path: string) =>
      Promise.resolve(path.startsWith("/credits/balance") ? b : h),
    );

  it("shows the real balance and activity", async () => {
    serve(
      balance(),
      ok({
        transactions: [
          tx("a", { creditsConsumed: 5 }),
          tx("b", { actionType: "credit_purchase", creditsAdded: 1000 }),
          tx("c", { actionType: "some_new_thing", createdAt: "nonsense" }),
        ],
      }),
    );
    render(<CreditsScreen />);
    expect(await screen.findByText("4,200")).toBeTruthy();
    expect(screen.getByText("5,000")).toBeTruthy();
    expect(screen.getByText("800")).toBeTruthy();
    expect(screen.getByText(/84% left this period\. Plan credits renew on Jan 31, 2027/)).toBeTruthy();
    expect(screen.queryByText("Running low on credits")).toBeNull();
    expect(screen.queryByText("9,000")).toBeNull(); // lifetime use, not an allowance

    expect(screen.getByText("-5")).toBeTruthy();
    expect(screen.getByText("+1,000")).toBeTruthy();
    expect(screen.getByText("some new thing")).toBeTruthy();
    expect(screen.getByText("Date not available")).toBeTruthy();
  });

  it("warns when little is left, with no renewal date it was not given", async () => {
    serve(balance({ creditBalance: 10, usedThisPeriod: 990, periodEnd: undefined }), ok({ transactions: [] }));
    render(<CreditsScreen />);
    expect(await screen.findByText("Running low on credits")).toBeTruthy();
    expect(screen.getByText("1% left this period")).toBeTruthy();
    expect(screen.getByText("No credit activity yet.")).toBeTruthy();
  });

  it("fails each half on its own, never as 0 credits or no activity", async () => {
    serve(FAILED, FAILED);
    render(<CreditsScreen />);
    expect(await screen.findByText("We couldn't load your credits.")).toBeTruthy();
    expect(await screen.findByText("We couldn't load your credit activity.")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.queryByText("No credit activity yet.")).toBeNull();

    serve(balance(), ok({ transactions: [] }));
    fireEvent.press(screen.getAllByText("Try again")[0]);
    expect(await screen.findByText("4,200")).toBeTruthy();
    expect(screen.getByText("We couldn't load your credit activity.")).toBeTruthy();
    fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByText("No credit activity yet.")).toBeTruthy();
  });

  it("keeps the last balance, marked as old, when a refresh fails", async () => {
    useCreditBalanceStore.setState({ balance: balance().data as never });
    serve(FAILED, ok({ transactions: [] }));
    render(<CreditsScreen />);
    expect(await screen.findByText(/may be out of date/)).toBeTruthy();
    expect(screen.getByText("4,200")).toBeTruthy();
  });

  it("opens checkout and never says credits were bought", async () => {
    serve(balance(), ok({ transactions: [] }));
    let finish: (v: unknown) => void = () => undefined;
    mockPost.mockReturnValue(new Promise((done) => (finish = done)));
    render(<CreditsScreen />);
    const buy = screen.getByLabelText("Buy 1,000 credits for $4.99");
    fireEvent.press(buy);
    fireEvent.press(buy);
    expect(state("Buy 1,000 credits for $4.99").busy).toBe(true);
    expect(state(/Buy 5,000/).disabled).toBe(true);
    await act(async () => finish(ok({ checkoutUrl: "https://checkout.stripe.com/x", sessionId: "x" })));

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledWith("https://checkout.stripe.com/x");
    expect(lastAlert()[0]).toBe("Finish paying in your browser");
    expect(JSON.stringify(alert.mock.calls)).not.toMatch(/Successful|have been added/);
  });

  it.each([
    ["the server refuses", () => mockPost.mockResolvedValue(FAILED)],
    [
      "the browser does not open",
      () => {
        mockPost.mockResolvedValue(ok({ checkoutUrl: "https://checkout.stripe.com/x" }));
        mockOpen.mockRejectedValue(new Error("x"));
      },
    ],
  ])("says nothing was charged when %s", async (_name, arrange) => {
    serve(balance(), ok({ transactions: [] }));
    arrange();
    render(<CreditsScreen />);
    await act(async () => fireEvent.press(screen.getByLabelText(/Buy 15,000/)));
    expect(lastAlert()[0]).toBe("Purchase could not be started");
  });
});

describe("notification preferences", () => {
  const preferences = {
    userId: "user-1",
    pushEnabled: true,
    emailEnabled: true,
    smsEnabled: false,
    channels: {
      dispute_update: true,
      score_change: true,
      payment_reminder: true,
      document_processed: true,
      recommendation: true,
      system: true,
      promotion: false,
    },
    quietHours: { enabled: false, start: "22:00", end: "00:30" },
  };

  it("shows what is saved and that no alerts are sent from it yet", async () => {
    mockGet.mockResolvedValue(ok({ preferences }));
    render(<NotificationPreferencesScreen />);
    expect(screen.getByText("Loading your notification preferences")).toBeTruthy();
    expect(await screen.findByText(/does not send email, push or text alerts/)).toBeTruthy();
    expect(screen.getByLabelText("Email").props.value).toBe(true);
    expect(screen.getByLabelText("Text message").props.value).toBe(false);
    expect(screen.getByLabelText("Product news and offers").props.value).toBe(false);
    expect(state("Save preferences").disabled).toBe(true);
  });

  it("saves a channel, a topic and quiet hours with PUT", async () => {
    mockGet.mockResolvedValue(ok({ preferences }));
    mockPut.mockImplementation((_p: string, body: object) =>
      Promise.resolve(ok({ preferences: { ...preferences, ...body } })),
    );
    render(<NotificationPreferencesScreen />);
    await screen.findByLabelText("Email");
    fireEvent(screen.getByLabelText("Email"), "valueChange", false);
    fireEvent(screen.getByLabelText("Payment reminders"), "valueChange", false);
    fireEvent(screen.getByLabelText("Use quiet hours"), "valueChange", true);
    expect(screen.getByText("10:00 PM")).toBeTruthy();
    expect(screen.getByText("12:30 AM")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Start one hour later"));
    expect(screen.getByText("11:00 PM")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("End one hour earlier"));
    expect(screen.getByText("11:30 PM")).toBeTruthy();

    await act(async () => fireEvent.press(screen.getByLabelText("Save preferences")));
    expect(mockPut).toHaveBeenCalledWith(
      "/notifications/preferences",
      {
        pushEnabled: true,
        emailEnabled: false,
        smsEnabled: false,
        channels: { ...preferences.channels, payment_reminder: false },
        quietHours: { enabled: true, start: "23:00", end: "23:30" },
      },
      { offlineSupport: false },
    );
    expect(screen.getByText("Notification preferences saved.")).toBeTruthy();
    expect(state("Save preferences").disabled).toBe(true);
  });

  it("keeps the choices and says so when the save fails", async () => {
    mockGet.mockResolvedValue(ok({ preferences }));
    mockPut.mockResolvedValue(FAILED);
    render(<NotificationPreferencesScreen />);
    fireEvent(await screen.findByLabelText("Push"), "valueChange", false);
    const button = screen.getByLabelText("Save preferences");
    await act(async () => {
      fireEvent.press(button);
      fireEvent.press(button);
    });
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert", { name: /couldn't save your preferences/ })).toBeTruthy();
    expect(screen.getByLabelText("Push").props.value).toBe(false);
    expect(state("Save preferences").disabled).toBe(false);
  });

  it("shows no switches when the choices could not be read", async () => {
    mockGet.mockResolvedValueOnce(FAILED).mockResolvedValueOnce(ok({ preferences }));
    render(<NotificationPreferencesScreen />);
    expect(await screen.findByText("We couldn't load your notification preferences.")).toBeTruthy();
    expect(screen.queryByLabelText("Email")).toBeNull();
    fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByLabelText("Email")).toBeTruthy();
  });
});

describe("connected accounts", () => {
  const account = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    accountName: `Account ${id}`,
    mask: "1234",
    currentBalance: 10.5,
    currency: "USD",
    lastSynced: null,
    ...over,
  });
  const bank = (over: Record<string, unknown> = {}) => ({
    id: "bank-1",
    institutionName: "First Bank",
    status: "connected",
    errorCode: null,
    errorMessage: null,
    consentExpiresAt: null,
    accounts: [account("a"), account("b", { mask: null })],
    ...over,
  });
  const serve = (banks: unknown, bureaus: unknown = ok([])) =>
    mockGet.mockImplementation((path: string) =>
      Promise.resolve(path.includes("connections") ? banks : bureaus),
    );

  it("offers no bureau connection, and shows linked banks", async () => {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
    serve(
      ok({
        connections: [
          bank({ accounts: [account("a", { lastSynced: ago(5) }), account("b", { lastSynced: ago(120) })] }),
          bank({ id: "bank-2", institutionName: null, accounts: [] }),
        ],
      }),
    );
    render(<ConnectedAccountsScreen />);
    expect(screen.getByText(/Loading your linked banks/)).toBeTruthy();
    expect(await screen.findByText("First Bank")).toBeTruthy();
    expect(screen.getByText(/Synced 5 min ago/)).toBeTruthy();
    expect(screen.getByText("Bank connection")).toBeTruthy();
    expect(screen.getByText(/No accounts have synced/)).toBeTruthy();
    expect(screen.getByText(/nothing to connect here/)).toBeTruthy();
    expect(screen.queryByText("Connect")).toBeNull();
    expect(screen.queryByText("Experian")).toBeNull();
  });

  it.each([
    [{ errorMessage: "Sign-in details changed" }, "Sign-in details changed"],
    [{ consentExpiresAt: "2027-01-01" }, /permission for this bank is expiring/],
    [{ errorCode: "ITEM_LOCKED" }, /ITEM_LOCKED/],
    [{}, "This connection needs attention."],
  ])("says why a bank needs attention: %j", async (over, reason) => {
    serve(ok({ connections: [bank({ status: "needs_attention", ...over })] }));
    render(<ConnectedAccountsScreen />);
    expect(await screen.findByText(reason)).toBeTruthy();
    expect(screen.getByText("Needs attention")).toBeTruthy();
  });

  it("a bank failure does not hide a real bureau link, and retries alone", async () => {
    serve(
      FAILED,
      ok([
        { bureau: "experian", connected: true, last_pull_date: new Date(Date.now() - 3 * 86400000).toISOString() },
        { bureau: "equifax", connected: false, last_pull_date: null },
      ]),
    );
    render(<ConnectedAccountsScreen />);
    expect(await screen.findByText("We could not load your linked banks.")).toBeTruthy();
    expect(screen.queryByText("You have not linked a bank yet.")).toBeNull();
    expect(screen.getByText("Experian")).toBeTruthy();
    expect(screen.queryByText("Equifax")).toBeNull();

    serve(ok({ connections: [] }));
    fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByText("You have not linked a bank yet.")).toBeTruthy();
  });

  it("a bureau failure does not hide the banks", async () => {
    serve(ok({ connections: [bank()] }), FAILED);
    render(<ConnectedAccountsScreen />);
    expect(await screen.findByText("First Bank")).toBeTruthy();
    expect(await screen.findByText("We could not check for earlier bureau links.")).toBeTruthy();
  });

  it("asks before disconnecting, and keeps the bank when that fails", async () => {
    serve(ok({ connections: [bank()] }));
    mockDelete.mockResolvedValue({ success: false });
    mockPost.mockResolvedValue({ success: false });
    render(<ConnectedAccountsScreen />);
    fireEvent.press(await screen.findByLabelText("Disconnect First Bank"));
    expect(lastAlert()[1]).toMatch(/removes all 2 of its accounts/);
    expect(mockDelete).not.toHaveBeenCalled();
    await choose("Disconnect");
    expect(lastAlert()[0]).toBe("Could not disconnect");
    expect(screen.getByText("First Bank")).toBeTruthy();
  });

  it("removes a bank only after the server does", async () => {
    serve(ok({ connections: [bank({ accounts: [account("a")] })] }));
    mockDelete.mockResolvedValue(ok({}));
    mockPost.mockResolvedValue(ok({}));
    render(<ConnectedAccountsScreen />);
    fireEvent.press(await screen.findByLabelText("Disconnect First Bank"));
    expect(lastAlert()[1]).toMatch(/removes its account/);
    serve(ok({ connections: [] }));
    await choose("Disconnect");
    expect(await screen.findByText("You have not linked a bank yet.")).toBeTruthy();
  });

  it("links a bank through the real flow", async () => {
    serve(ok({ connections: [] }));
    render(<ConnectedAccountsScreen />);
    fireEvent.press(await screen.findByLabelText("Link a bank account"));
    act(() => screen.getByTestId("plaid").props.onExit("BROKE"));
    expect(lastAlert()[0]).toBe("Could not link your bank");

    fireEvent.press(screen.getByLabelText("Link a bank account"));
    act(() => screen.getByTestId("plaid").props.onExit());
    expect(alert).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByLabelText("Link a bank account"));
    serve(ok({ connections: [bank()] }));
    await act(async () => screen.getByTestId("plaid").props.onSuccess());
    expect(await screen.findByText("First Bank")).toBeTruthy();
  });
});

describe("transaction rules", () => {
  const rule = (over: Record<string, unknown> = {}) => ({
    id: "r1",
    name: "Coffee",
    conditions: [{ type: "merchant_contains", value: "cafe" }],
    conditionLogic: "AND",
    actions: [{ type: "set_category", value: "Food & Dining" }],
    isActive: true,
    priority: 0,
    matchCount: 47,
    ...over,
  });
  const open = async (rules: unknown[] = []) => {
    mockGet.mockResolvedValue(ok({ rules }));
    render(<TransactionRulesScreen />);
    fireEvent.press(await screen.findByLabelText("Add a rule"));
  };
  const type = (label: string, value: string) =>
    fireEvent.changeText(screen.getByLabelText(label), value);
  const save = () => act(async () => fireEvent.press(screen.getByLabelText("Save rule")));

  it("describes every kind of rule, and claims no matches", async () => {
    mockGet.mockResolvedValue(
      ok({
        rules: [
          rule(),
          rule({
            id: "r2",
            name: "Other",
            conditionLogic: "OR",
            conditions: [
              { type: "amount_between", value: 5, secondaryValue: 10 },
              { type: "brand_new", value: "x" },
            ],
            actions: [
              { type: "ignore", value: true },
              { type: "add_tag", value: "work" },
            ],
          }),
        ],
      }),
    );
    render(<TransactionRulesScreen />);
    expect(screen.getByLabelText("Loading your rules")).toBeTruthy();
    expect(await screen.findByText("When: Merchant contains cafe")).toBeTruthy();
    expect(screen.getByText("Then: Set category to Food & Dining")).toBeTruthy();
    expect(screen.getByText("When: Amount between 5 and 10 or brand new x")).toBeTruthy();
    expect(screen.getByText("Then: Ignore the transaction, Add tag work")).toBeTruthy();
    expect(screen.getByText(/not\s+applied to your transactions yet/)).toBeTruthy();
    expect(screen.queryByText(/47|matches/)).toBeNull();
  });

  it("does not read a failed load as no rules", async () => {
    mockGet.mockResolvedValueOnce(FAILED).mockResolvedValueOnce(ok({ rules: [] }));
    render(<TransactionRulesScreen />);
    expect(await screen.findByText("We could not load your rules.")).toBeTruthy();
    expect(screen.queryByText("No rules yet.")).toBeNull();
    fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByText("No rules yet.")).toBeTruthy();
  });

  it("switches a rule only when the server did", async () => {
    mockGet.mockResolvedValue(ok({ rules: [rule(), rule({ id: "r2", name: "Rent" })] }));
    mockPatch.mockResolvedValueOnce(FAILED).mockResolvedValueOnce(ok({ rule: rule() }));
    render(<TransactionRulesScreen />);
    const flip = () =>
      act(async () => {
        fireEvent(screen.getByLabelText("Coffee rule"), "valueChange", false);
      });
    await screen.findByLabelText("Coffee rule");
    await flip();
    expect(lastAlert()).toEqual(["Could not change the rule", "Coffee is still on. Please try again."]);
    expect(screen.getByLabelText("Coffee rule").props.value).toBe(true);
    await flip();
    expect(mockPatch).toHaveBeenLastCalledWith("/financial/transaction-rules/r1", { isActive: false });
    expect(screen.getByLabelText("Coffee rule").props.value).toBe(false);
    expect(screen.getByLabelText("Rent rule").props.value).toBe(true);
  });

  it("says a rule that is off is still off", async () => {
    mockGet.mockResolvedValue(ok({ rules: [rule({ isActive: false })] }));
    mockPatch.mockResolvedValue(FAILED);
    render(<TransactionRulesScreen />);
    const toggle = await screen.findByLabelText("Coffee rule");
    await act(async () => {
      fireEvent(toggle, "valueChange", true);
    });
    expect(lastAlert()[1]).toMatch(/still off/);
  });

  it("asks before deleting, and keeps the rule when that fails", async () => {
    mockGet.mockResolvedValue(ok({ rules: [rule()] }));
    mockDelete.mockResolvedValueOnce(FAILED).mockResolvedValueOnce(ok({ id: "r1" }));
    render(<TransactionRulesScreen />);
    fireEvent.press(await screen.findByLabelText("Delete Coffee rule"));
    expect(mockDelete).not.toHaveBeenCalled();
    await choose("Delete");
    expect(lastAlert()[0]).toBe("Could not delete the rule");
    expect(screen.getByText("Coffee")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("Delete Coffee rule"));
    await choose("Delete");
    expect(screen.queryByText("Coffee")).toBeNull();
  });

  it("creates a rule once, keeping what was typed when the first try fails", async () => {
    await open();
    type("Rule name", " Coffee ");
    type("Text to look for", "cafe");
    fireEvent.press(screen.getByLabelText("Food & Dining"));
    expect(state("Food & Dining").checked).toBe(true);
    mockPost.mockResolvedValueOnce(FAILED).mockResolvedValueOnce(ok({ rule: rule() }));

    await save();
    expect(screen.getByRole("alert", { name: /couldn't save this rule/ })).toBeTruthy();
    expect(screen.getByLabelText("Text to look for").props.value).toBe("cafe");

    const button = screen.getByLabelText("Save rule");
    await act(async () => {
      fireEvent.press(button);
      fireEvent.press(button);
    });
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockPost).toHaveBeenLastCalledWith("/financial/transaction-rules", {
      name: "Coffee",
      conditions: [{ type: "merchant_contains", value: "cafe" }],
      conditionLogic: "AND",
      actions: [{ type: "set_category", value: "Food & Dining" }],
      isActive: true,
    });
    expect(screen.getByText("Coffee")).toBeTruthy();
    expect(screen.queryByLabelText("Save rule")).toBeNull();
  });

  it("says what is missing, and sends an amount as a number", async () => {
    await open();
    const problem = async (text: RegExp) => {
      await save();
      expect(screen.getByRole("alert", { name: text })).toBeTruthy();
    };
    await problem(/name/);
    type("Rule name", "Big");
    await problem(/look for/);
    fireEvent.press(screen.getByLabelText("Amount greater than"));
    type("Amount", "lots");
    await problem(/as a number/);
    type("Amount", "$1,250");
    fireEvent.press(screen.getByLabelText("Add tag"));
    await problem(/tag/);
    type("Tag", "large");
    expect(mockPost).not.toHaveBeenCalled();

    mockPost.mockResolvedValue(ok({ rule: rule() }));
    await save();
    expect(mockPost.mock.calls[0][1]).toMatchObject({
      conditions: [{ type: "amount_greater_than", value: 1250 }],
      actions: [{ type: "add_tag", value: "large" }],
    });
  });

  it("marks tax deductible with a flag, and can be cancelled", async () => {
    await open();
    type("Rule name", "Office");
    type("Text to look for", "staples");
    fireEvent.press(screen.getByLabelText("Mark tax deductible"));
    mockPost.mockResolvedValue(FAILED);
    await save();
    expect(mockPost.mock.calls[0][1].actions).toEqual([{ type: "mark_tax_deductible", value: true }]);
    fireEvent.press(screen.getByLabelText("Cancel"));
    expect(screen.queryByLabelText("Save rule")).toBeNull();
  });
});

describe("settings list", () => {
  it("opens screens in the app and legal pages in the browser", async () => {
    render(<SettingsScreen />);
    fireEvent.press(screen.getByRole("button", { name: "Credits" }));
    expect(router.push).toHaveBeenCalledWith("/settings/credits");
    fireEvent.press(screen.getByRole("link", { name: "Terms of Service" }));
    expect(mockOpen.mock.calls[0][0]).toMatch(/\/terms$/);

    mockOpen.mockRejectedValueOnce(new Error("x"));
    fireEvent.press(screen.getByRole("link", { name: "Privacy Policy" }));
    await waitFor(() => expect(lastAlert()[0]).toBe("Could not open your browser"));
  });

  it("asks, signs out, then leaves", async () => {
    mockSignOut.mockResolvedValue({ error: null });
    render(<SettingsScreen />);
    fireEvent.press(screen.getByLabelText("Sign Out"));
    expect(mockSignOut).not.toHaveBeenCalled();
    await choose("Sign Out");
    expect(mockSignOut).toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith("/(auth)/login");
  });

  it("stays, and says so, when signing out fails", async () => {
    mockSignOut.mockRejectedValue(new Error("offline"));
    render(<SettingsScreen />);
    fireEvent.press(screen.getByLabelText("Sign Out"));
    await choose("Sign Out");
    expect(lastAlert()[0]).toBe("Could not sign you out");
    expect(router.replace).not.toHaveBeenCalled();
  });
});
