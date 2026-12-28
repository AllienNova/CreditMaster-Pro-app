import { latestPerBureau, parseReports } from "@/lib/credit-bureau/parse-reports";

const body = (...reports: unknown[]) => ({ success: true, data: { reports } });
const stored = (over: Record<string, unknown> = {}) => ({
  id: "r-1",
  bureau: "experian",
  reportDate: "2026-12-01T00:00:00.000Z",
  score: 712,
  ...over,
});

describe("parseReports", () => {
  it("reads items a bureau client stored, in snake_case", () => {
    const [report] = parseReports(
      body(
        stored({
          accounts: [
            {
              id: "a-1",
              creditor_name: "Harbor Bank",
              account_number: "****1234",
              balance: 0,
              credit_limit: 500,
              payment_status: "charged_off",
              opened_date: "2020-03-01",
            },
          ],
          inquiries: [{ id: "i-1", creditor_name: "Oak Auto", inquiry_type: "hard", inquiry_date: "2026-11-02" }],
          publicRecords: [{ id: "p-1", record_type: "tax_lien", filing_date: "2019-01-01", amount: 90 }],
        }),
      ),
    );
    expect(report.accounts[0]).toEqual({
      id: "a-1",
      creditorName: "Harbor Bank",
      accountEnding: "1234",
      balance: 0,
      creditLimit: 500,
      paymentStatus: "charged_off",
      openedDate: "2020-03-01",
    });
    expect(report.inquiries[0]).toMatchObject({ creditorName: "Oak Auto", inquiryType: "hard" });
    expect(report.publicRecords[0]).toMatchObject({ recordType: "tax_lien", amount: 90 });
  });

  it("reads items the report parser stored, in camelCase", () => {
    const [report] = parseReports(
      body(stored({ accounts: [{ creditorName: "Pine", accountNumber: "9876", paymentStatus: "late_30" }] })),
    );
    expect(report.accounts[0]).toMatchObject({
      id: "account-0",
      creditorName: "Pine",
      accountEnding: "9876",
      paymentStatus: "late_30",
    });
  });

  it("keeps a missing value missing", () => {
    const [report] = parseReports(
      body(stored({ score: undefined, accounts: [{}], inquiries: [{}], publicRecords: [{}] })),
    );
    expect(report.score).toBeNull();
    expect(report.accounts[0]).toMatchObject({ creditorName: "Unnamed account", balance: null, accountEnding: null });
    expect(report.inquiries[0]).toMatchObject({ creditorName: "Unnamed company", inquiryDate: null });
    expect(report.publicRecords[0]).toMatchObject({ recordType: "Public record", amount: null });
  });

  it("drops rows it cannot place", () => {
    expect(parseReports(body(stored({ bureau: "other" }), stored({ id: "" }), stored({ reportDate: null }), 7))).toEqual([]);
  });

  it.each([[null], [{}], [{ success: true, data: {} }], [{ data: { experian: { success: true } } }]])(
    "throws on %j rather than reporting no reports",
    (json) => {
      expect(() => parseReports(json)).toThrow("Unexpected credit reports response");
    },
  );
});

describe("latestPerBureau", () => {
  it("keeps the first, newest report of each bureau", () => {
    const reports = parseReports(
      body(stored({ id: "new" }), stored({ id: "eq", bureau: "equifax" }), stored({ id: "old" })),
    );
    expect(latestPerBureau(reports).map((r) => r.id)).toEqual(["new", "eq"]);
  });
});
