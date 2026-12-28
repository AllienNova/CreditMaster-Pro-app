import type { CreditReportItem } from "../ai-dispute-analyzer";
import { itemsToCheck } from "../items-to-check";

const item = (over: Partial<CreditReportItem> = {}): CreditReportItem => ({
  id: "a-1",
  type: "account",
  creditorName: "Example Bank",
  status: "charged_off",
  bureau: "experian",
  isNegative: true,
  ...over,
});

describe("itemsToCheck", () => {
  it("leaves out accounts in good standing", () => {
    expect(itemsToCheck([item({ isNegative: false })])).toEqual([]);
  });

  it("asks about the balance only when the report has one", () => {
    const [without] = itemsToCheck([item()]);
    const [zero] = itemsToCheck([item({ balance: 0 })]);
    expect(without.questions).not.toContain("Is the balance right?");
    expect(zero.questions).toContain("Is the balance right?");
  });

  it("asks about late payments only when some are recorded", () => {
    const late = "Were the payments marked late really late?";
    expect(itemsToCheck([item({ paymentHistory: "CC60C" })])[0].questions).toContain(late);
    expect(itemsToCheck([item({ paymentHistory: "CCCC" })])[0].questions).not.toContain(late);
  });

  it("asks whether a paid collection shows as paid", () => {
    const paid = "If you paid it, does the report show it as paid?";
    expect(itemsToCheck([item({ type: "collection" })])[0].questions).toContain(paid);
    expect(itemsToCheck([item()])[0].questions).not.toContain(paid);
  });

  it("orders by name, not by a guess at which would succeed", () => {
    const ordered = itemsToCheck([
      item({ id: "z", creditorName: "Zeta" }),
      item({ id: "a", creditorName: "Alpha", type: "collection" }),
    ]);
    expect(ordered.map(({ id }) => id)).toEqual(["a", "z"]);
  });
});
