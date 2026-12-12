/**
 * The dispute letter's frame (ADR-0019): everything around the body the model
 * writes. The sender's name and address come from the profile and the bureau's
 * address from one sourced module, so none of them is sent to the model.
 */

import { composeDisputeLetter, composeLetter } from "../dispute-letter";

const sender = {
  fullName: "Ada Q. Lovelace",
  address: "12 Analytical Row\nApt 3\nLondon, KY 40741",
};

const body =
  "I dispute the late payment Capital One reports for March 2024; it was paid on time.\n\n" +
  "Please reinvestigate it under Section 611 of the Fair Credit Reporting Act.";

describe("composeDisputeLetter", () => {
  it("frames the body with the profile's identity, the date and the bureau's dispute address", () => {
    const letter = composeDisputeLetter({
      sender,
      letterDate: "2026-10-24",
      bureau: "equifax",
      accountLast4: "4821",
      body,
    });

    expect(letter).toBe(
      [
        "Ada Q. Lovelace\n12 Analytical Row\nApt 3\nLondon, KY 40741",
        "October 24, 2026",
        "Equifax Information Services LLC\nP.O. Box 740256\nAtlanta, GA 30374",
        "Re: Request for reinvestigation of disputed information, account ending in 4821",
        "To whom it may concern:",
        body,
        "Sincerely,\n\nAda Q. Lovelace",
      ].join("\n\n"),
    );
  });

  it("names no account when the user gave no digits", () => {
    const letter = composeDisputeLetter({
      sender,
      letterDate: "2026-10-24",
      bureau: "experian",
      accountLast4: null,
      body,
    });

    expect(letter.split("\n\n")[3]).toBe(
      "Re: Request for reinvestigation of disputed information",
    );
    expect(letter).not.toMatch(/ending in/);
  });

  it.each([
    ["experian", "Experian\nP.O. Box 4500\nAllen, TX 75013"],
    ["transunion", "TransUnion LLC\nConsumer Dispute Center\nP.O. Box 2000\nChester, PA 19016"],
  ] as const)("addresses %s at its dispute address", (bureau, address) => {
    const letter = composeDisputeLetter({
      sender,
      letterDate: "2026-10-24",
      bureau,
      accountLast4: null,
      body,
    });

    expect(letter.split("\n\n")[2]).toBe(address);
  });
});

// A strategy letter to a company (ADR-0020): its name from the strategy's
// input, its address from the user, its reference line from the strategy.
describe("composeLetter", () => {
  it("addresses the letter to the recipient given, under the subject given", () => {
    const letter = composeLetter({
      sender,
      letterDate: "2026-10-24",
      recipient: "Midland Credit Management\nPO Box 301030\nLos Angeles, CA 90030",
      subject: "Re: Request for validation of debt",
      accountLast4: "4821",
      body,
    });

    expect(letter).toBe(
      [
        "Ada Q. Lovelace\n12 Analytical Row\nApt 3\nLondon, KY 40741",
        "October 24, 2026",
        "Midland Credit Management\nPO Box 301030\nLos Angeles, CA 90030",
        "Re: Request for validation of debt, account ending in 4821",
        "To whom it may concern:",
        body,
        "Sincerely,\n\nAda Q. Lovelace",
      ].join("\n\n"),
    );
  });

  it("names no account when the user gave no digits", () => {
    const letter = composeLetter({
      sender,
      letterDate: "2026-10-24",
      recipient: "Midland Credit Management\nPO Box 301030\nLos Angeles, CA 90030",
      subject: "Re: Request for validation of debt",
      accountLast4: null,
      body,
    });

    expect(letter.split("\n\n")[3]).toBe("Re: Request for validation of debt");
  });
});
