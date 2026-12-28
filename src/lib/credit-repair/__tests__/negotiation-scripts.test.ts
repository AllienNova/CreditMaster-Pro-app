/** The scripts are read to, or posted to, a collector, so they may claim only what the user gave. */

import {
  composeNegotiationScripts,
  type NegotiationScriptRequest,
} from "../negotiation-scripts";

const REQUEST: NegotiationScriptRequest = {
  sender: { fullName: "Dana Example", address: "1 Test Lane\nTestville, TX 75001" },
  email: "dana@example.test",
  reference: "REF-1",
  agency: "Example Agency",
  originalCreditor: "Example Bank",
  currentBalance: 4500,
  offerAmount: 1125,
  offerPercentage: 25,
  financialHardship: false,
  letterDate: "2026-03-01",
};

const all = (over: Partial<NegotiationScriptRequest> = {}) =>
  Object.values(composeNegotiationScripts({ ...REQUEST, ...over }));

describe("composeNegotiationScripts", () => {
  it("offers the amount and percentage chosen, to the named agency, in every script", () => {
    for (const script of all()) {
      expect(script).toContain("$1125.00 (25% of the");
      expect(script).toContain("$4500.00");
      expect(script).toContain("Example Agency");
      expect(script).toContain("REF-1");
      expect(script).not.toContain("40%");
    }
  });

  it("signs with the profile name and address, never the email", () => {
    const { phoneScript, emailScript, letterScript } = composeNegotiationScripts(REQUEST);
    expect(phoneScript).toContain("my name is Dana Example.");
    expect(emailScript).toMatch(/Sincerely,\nDana Example$/);
    expect(letterScript).toMatch(/^Dana Example\n1 Test Lane\nTestville, TX 75001\n\nMarch 1, 2026/);
    expect(letterScript).toMatch(/Sincerely,\n\nDana Example$/);
  });

  it("claims hardship only when the user said so", () => {
    expect(all().join()).not.toMatch(/hardship|unable to pay/i);

    const { emailScript, letterScript } = composeNegotiationScripts({
      ...REQUEST,
      financialHardship: true,
    });
    expect(emailScript).toContain("I am experiencing financial hardship");
    expect(letterScript).toContain("I am experiencing financial hardship");
  });

  it("names the original creditor when given and says nothing when not", () => {
    expect(all().join()).toContain("originally with Example Bank");
    const without = all({ originalCreditor: undefined }).join();
    expect(without).not.toMatch(/original creditor|originally with|undefined|Unknown/i);
  });
});
