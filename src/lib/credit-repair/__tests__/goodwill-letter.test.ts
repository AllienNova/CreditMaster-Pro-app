/**
 * The goodwill letter's frame: everything around the body the model writes.
 *
 * The sender's name and address, the account reference and the signature are
 * set here from what the user saved, so none of them is sent to the external
 * model and none of them can be paraphrased or invented by it. The parts every
 * composed letter shares are tested in src/lib/letters/__tests__.
 */

import { composeGoodwillLetter } from "../goodwill-letter";

const sender = {
  fullName: "Ada Q. Lovelace",
  address: "12 Analytical Row\nApt 3\nLondon, KY 40741",
};

const body =
  "I am writing about the payment that was due on June 15, 2024.\n\n" +
  "I would be grateful if you would consider removing it as a courtesy.";

describe("composeGoodwillLetter", () => {
  const letter = composeGoodwillLetter({
    sender,
    letterDate: "2026-10-23",
    creditorName: "Everyday Bank",
    accountLast4: "4821",
    body,
  });
  const blocks = letter.split("\n\n");

  it("opens with the sender's name and address exactly as saved", () => {
    expect(blocks[0]).toBe("Ada Q. Lovelace\n12 Analytical Row\nApt 3\nLondon, KY 40741");
  });

  it("dates the letter, then names the creditor and the account", () => {
    expect(blocks[1]).toBe("October 23, 2026");
    expect(blocks[2]).toBe("Everyday Bank");
    expect(blocks[3]).toBe(
      "Re: Request for a goodwill adjustment, account ending in 4821",
    );
    expect(blocks[4]).toBe("Dear Everyday Bank,");
  });

  it("carries the body unchanged and signs with the saved name", () => {
    expect(letter).toContain(`Dear Everyday Bank,\n\n${body}\n\nSincerely,`);
    expect(letter.endsWith("Sincerely,\n\nAda Q. Lovelace")).toBe(true);
  });
});
