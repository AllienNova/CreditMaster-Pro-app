/**
 * Tests for the `credit_accounts` -> `CreditReportItem` adapter.
 *
 * The load-bearing behaviour here is what the adapter refuses to do: it does
 * not treat an unrecognised payment status as adverse, and it does not invent
 * a bureau. Both would manufacture a dispute opportunity against an account
 * that does not have one.
 */

import {
  describeItem,
  isAdverseStatus,
  toCreditReportItem,
  type CreditAccountRow,
} from "../credit-account-items";

const baseRow: CreditAccountRow = {
  id: "acct-1",
  account_type: "credit_card",
  creditor_name: "Example Bank",
  account_number: "****1234",
  balance: 1240.55,
  credit_limit: 3000,
  payment_status: "current",
  opened_date: "2019-03-14",
  payment_history: ["C", "C", "C"],
};

describe("isAdverseStatus", () => {
  it.each(["charged_off", "collection", "late_30", "late_90", "repossession"])(
    "treats %s as adverse",
    (status) => {
      expect(isAdverseStatus(status)).toBe(true);
    },
  );

  it.each(["current", "paid", "closed", "paid_in_full"])(
    "does not treat %s as adverse",
    (status) => {
      expect(isAdverseStatus(status)).toBe(false);
    },
  );

  it("is case- and whitespace-insensitive", () => {
    expect(isAdverseStatus("  Charged_Off ")).toBe(true);
  });

  it("does not treat an unknown status as adverse", () => {
    // Guessing "adverse" here would invent a dispute against a healthy
    // account, which is worse than missing a real one.
    expect(isAdverseStatus("transferred")).toBe(false);
    expect(isAdverseStatus(null)).toBe(false);
    expect(isAdverseStatus(undefined)).toBe(false);
  });
});

describe("toCreditReportItem", () => {
  it("maps a healthy card to a non-negative account item", () => {
    const item = toCreditReportItem(baseRow, "experian");
    expect(item).toMatchObject({
      id: "acct-1",
      type: "account",
      creditorName: "Example Bank",
      status: "open",
      balance: 1240.55,
      creditLimit: 3000,
      bureau: "experian",
      isNegative: false,
    });
    expect(item.dateOpened?.toISOString()).toContain("2019-03-14");
  });

  it("maps a charge-off to an adverse item", () => {
    const item = toCreditReportItem(
      { ...baseRow, payment_status: "charged_off" },
      "equifax",
    );
    expect(item.status).toBe("charged_off");
    expect(item.isNegative).toBe(true);
  });

  it("treats a card reported in collection as a collection item", () => {
    // The dispute reasons the analyzer offers depend on this, so the account
    // type alone is not enough.
    const item = toCreditReportItem(
      { ...baseRow, account_type: "credit_card", payment_status: "collection" },
      "transunion",
    );
    expect(item.type).toBe("collection");
  });

  it("collapses payment history to a string the analyzer can match on", () => {
    const fromArray = toCreditReportItem(
      { ...baseRow, payment_history: ["C", "C", "30", "C"] },
      "experian",
    );
    expect(fromArray.paymentHistory).toBe("CC30C");

    const fromString = toCreditReportItem(
      { ...baseRow, payment_history: "CCC60CC" },
      "experian",
    );
    expect(fromString.paymentHistory).toBe("CCC60CC");
  });

  it("leaves payment history undefined when the column holds nothing usable", () => {
    for (const raw of [null, undefined, {}, [], ""]) {
      const item = toCreditReportItem({ ...baseRow, payment_history: raw }, "experian");
      expect(item.paymentHistory).toBeUndefined();
    }
  });

  it("coerces numeric columns that arrive as strings", () => {
    // Postgres `numeric` comes back as a string through some client paths.
    const item = toCreditReportItem(
      { ...baseRow, balance: "1240.55", credit_limit: "3000" },
      "experian",
    );
    expect(item.balance).toBe(1240.55);
    expect(item.creditLimit).toBe(3000);
  });

  it("leaves unparseable numbers undefined rather than zero", () => {
    // Zero is a meaningful balance; it must not stand in for "unknown".
    const item = toCreditReportItem(
      { ...baseRow, balance: "not-a-number", credit_limit: null },
      "experian",
    );
    expect(item.balance).toBeUndefined();
    expect(item.creditLimit).toBeUndefined();
  });

  it("omits an absent open date instead of defaulting to now", () => {
    const item = toCreditReportItem({ ...baseRow, opened_date: null }, "experian");
    expect(item.dateOpened).toBeUndefined();
  });
});

describe("describeItem", () => {
  it("names the real creditor and the nature of the item", () => {
    expect(
      describeItem(toCreditReportItem({ ...baseRow, payment_status: "collection" }, "experian")),
    ).toBe("Example Bank — collection account");

    expect(
      describeItem(toCreditReportItem({ ...baseRow, payment_status: "charged_off" }, "experian")),
    ).toBe("Example Bank — charge-off");

    expect(
      describeItem(
        toCreditReportItem(
          { ...baseRow, payment_history: ["C", "30", "C"] },
          "experian",
        ),
      ),
    ).toBe("Example Bank — 30-day late payment");
  });

  it("reports the worst delinquency present, not the first found", () => {
    expect(
      describeItem(
        toCreditReportItem(
          { ...baseRow, payment_history: ["30", "60", "90"] },
          "experian",
        ),
      ),
    ).toBe("Example Bank — 90-day late payment");
  });
});
