/**
 * The parts every composed letter shares (ADR-0019): the check a model-written
 * body must pass, the account digits a reference line may carry, and the
 * letter's date. Moved here from goodwill-letter.test.ts on 2026-10-24, when
 * dispute letters became the second letter composed this way.
 */

import {
  findBodyProblem,
  findIdentifyingText,
  formatCalendarDate,
  isCalendarDate,
  isLetterDate,
  lastFourDigits,
  localCalendarDate,
  todayInUtc,
} from "../letter-parts";

const body =
  "I am writing about the payment that was due on June 15, 2024.\n\n" +
  "I would be grateful if you would consider removing it as a courtesy.";

describe("findBodyProblem", () => {
  it("accepts a body that is only paragraphs", () => {
    expect(findBodyProblem(body)).toBeNull();
  });

  it("accepts a closing sentence that is part of the body", () => {
    expect(
      findBodyProblem(`${body}\n\nThank you for your time and consideration.`),
    ).toBeNull();
  });

  it.each([
    ["[Your Name]", "square brackets"],
    ["{{full_name}}", "braces"],
    ["<Your Address>", "angle brackets"],
  ])("refuses a placeholder in %s (%s)", (placeholder) => {
    expect(findBodyProblem(`${body}\n\n${placeholder}`)).toMatch(/placeholder/);
  });

  it.each([
    ["[Your\nName]", "square brackets"],
    ["{{full\nname}}", "braces"],
  ])("refuses a placeholder broken across lines in %s (%s)", (placeholder) => {
    expect(findBodyProblem(`${body}\n\n${placeholder}`)).toMatch(/placeholder/);
  });

  it.each(["Name: ____", "Signed: __________", "My account ___ was closed"])(
    "refuses a blank to fill in written with underscores: %s",
    (line) => {
      expect(findBodyProblem(`${body}\n\n${line}`)).toMatch(/placeholder/);
    },
  );

  it.each([
    ["I dispute [Your Name", "a square bracket"],
    ["Signed, {full_name", "a brace"],
  ])("refuses a placeholder that is opened and never closed: %s (%s)", (line) => {
    expect(findBodyProblem(`${body}\n\n${line}`)).toMatch(/placeholder/);
  });

  // Angle brackets stay within a line: a body may compare amounts with them.
  it("accepts angle brackets that compare amounts on separate lines", () => {
    expect(
      findBodyProblem(
        "The balance was reported as < $500 in March.\n\nIt is now reported as > $900, which is wrong.",
      ),
    ).toBeNull();
  });

  it.each([
    "Dear Everyday Bank,",
    "To whom it may concern:",
    "Hello,",
    "Good morning,",
    "Good afternoon Equifax,",
    "Greetings,",
  ])(
    "refuses a body that opens with its own greeting: %s",
    (greeting) => {
      expect(findBodyProblem(`${greeting}\n\n${body}`)).toMatch(/greeting/);
    },
  );

  it.each([
    "I dispute this. Dear Equifax,",
    "Thank you. To whom it may concern:",
  ])("refuses a salutation that follows a sentence on the same line: %s", (line) => {
    expect(findBodyProblem(`${line}\n\n${body}`)).toMatch(/greeting/);
  });

  it.each([
    ["a greeting word inside a sentence", "The agent said good morning and hung up."],
    ["the word dear inside a sentence", "My dear friend co-signed the loan. It was paid on time."],
  ])("accepts %s", (_label, line) => {
    expect(findBodyProblem(`${body}\n\n${line}`)).toBeNull();
  });

  it("refuses a greeting that comes after an opening paragraph", () => {
    expect(
      findBodyProblem(`I am writing again about my dispute.\n\nDear Equifax,\n\n${body}`),
    ).toMatch(/greeting/);
  });

  it.each([
    "Sincerely,",
    "Sincerely yours,",
    "Best regards,",
    "Respectfully yours,",
    "Kind regards",
    "Thank you,",
    "Thanks,",
    "Very truly yours,",
    "Truly yours,",
    "Yours faithfully,",
    "Cordially,",
    "Warmest regards,",
    "Sincerely.",
    "Sincerely, Customer",
    "Regards, Ada Q. Lovelace",
    "Best, Jo",
    "All the best,",
    "Cheers,",
    "Many thanks,",
    "Yours,",
    "Sincerely Customer",
    "Regards Ada Lovelace",
    "Best regards Jo",
    "Sincerely - Ada",
    "With thanks,",
  ])(
    "refuses a body that signs itself off: %s",
    (signOff) => {
      expect(findBodyProblem(`${body}\n\n${signOff}`)).toMatch(/signs/);
    },
  );

  it.each([
    ["a sentence that opens with a closing word", "Respectfully, I ask that you delete this account."],
    ["thanks given as a sentence", "Thank you."],
    ["a sentence about re-insertion", "Re-insertion of a deleted item is barred by FCRA § 611(a)(5)(B)."],
    ["a sentence that opens with best", "Best of all, the account was paid in full."],
    ["a creditor whose name opens with a closing word", "Best Buy Credit Card"],
    ["a sentence that opens with regards", "Regards to the balance, it was paid in March."],
    ["a sentence about references", "Reference letters from the lender were enclosed."],
  ])("accepts %s as part of the body", (_label, line) => {
    expect(findBodyProblem(`${body}\n\n${line}`)).toBeNull();
  });

  it.each([
    "Re: Account ending in 1234",
    "Subject: Goodwill request",
    "Re - Capital One account",
    "Regarding: my dispute",
    "Reference: Capital One account",
    "Ref: dispute of the late payment",
  ])(
    "refuses a body with its own reference line: %s",
    (line) => {
      expect(findBodyProblem(`${line}\n\n${body}`)).toMatch(/reference/);
    },
  );
});

describe("findIdentifyingText", () => {
  // Enough dots that a backtracking match takes seconds; a linear one, a millisecond.
  const DOTS = 46;
  const SENDER = {
    fullName: "Ada Q. Lovelace",
    address: "12 Analytical Row\nApt 3\nLondon, KY 40741",
  };
  const reason = (value: string) => [{ label: "The reason", value }];
  const NUMBER =
    "The reason contains a long number, such as an account or phone number, or an email address. Take it out: they are not sent to the AI that writes your letter.";
  const NAME =
    "The reason contains your name. Take it out: your letter is signed with the name in your profile, which is not sent to the AI that writes it.";
  const ADDRESS =
    "The reason contains your address. Take it out: your letter's return address is the one in your profile, which is not sent to the AI that writes it.";

  it("lets through what a dispute is told with: dates, amounts, years, a ZIP code, a city and the last four digits", () => {
    const text =
      "Reported 30 days late on 2024-03-15 (03/15/2024) for $12,450.33, $1250 and 125000, " +
      "during 2023-2024, on the account ending 4821, at the London branch, " +
      "with statements mailed to London, KY 40741.";

    expect(findIdentifyingText(reason(text), SENDER)).toBeNull();
  });

  it.each([
    ["seven digits run together", "Account 7319004 was paid"],
    ["an account number run together", "Account 73190042556 was paid"],
    ["an account number in groups", "Account 7319 0042 5566 was paid"],
    ["an account number joined by dashes", "Account 7319-0042-5566 was paid"],
    ["a phone number", "I called 555-123-4567 twice"],
    ["a phone number with its area code in brackets", "I called (555) 123-4567 twice"],
    ["an email address", "I wrote to disputes@example.com"],
    ["a local phone number", "Call me at 555-1234"],
    ["a local phone number with a space", "Call me at 555 1234"],
    ["an account number in short groups", "The account 12-34567-89 was opened fraudulently"],
    ["an account number in two groups", "My account number is 1234 5678"],
    ["an account number in pairs", "Account 73 19 00 42 55 66 48 21 was paid."],
    ["six digits named as an account", "Account 123456 is not mine"],
    ["five digits named as a card number", "Card no. 73190 was closed"],
    // Indistinguishable from an eight-digit account number; written as a date it passes.
    ["a date written as eight digits run together", "Reported on 20240315"],
    ["a number named as an account in a date's shape", "Account number 2024-03-15 is not mine"],
    ["a card number in a date's shape", "Card #2024-03-15 was closed"],
    ["digits in a date's shape that name no day", "Account 9999-99-99 is not mine"],
    ["digits in a date's shape that name no day, unnamed", "Reported on 9999-99-99"],
    ["a named account in brackets", "The account (12345) is not mine"],
    ["a named account with a slash", "account 12/3456 was closed"],
    ["full-width digits", "Account １２３４５６７ was paid"],
    ["digits in another script", "Account ٧٣١٩٠٠٤٢ was paid"],
    ["a date glued to more digits", "Reference 99-2024-03-15 on file"],
    ["a date with more digits glued after it", "Reference 2024-03-15-9999 on file"],
    ["a phone number in another script", "I called ٥٥٥١٢٣٤٥٦٧ twice"],
  ])("refuses %s", (_label, text) => {
    expect(findIdentifyingText(reason(text), SENDER)).toBe(NUMBER);
  });

  it.each([
    ["a dollar amount without commas", "The balance reported was $1250000 but it was paid in full"],
    ["a dollar amount in the hundreds of millions", "The purchase was $123,456,789.01 and was paid on time"],
    ["the last four digits after the word account", "Account 4821 was paid on time"],
    ["late payments counted in days", "Reported 30 60 90 days late"],
    ["a US date written with dashes", "Reported on 10-15-2024"],
    ["a US date written with dots", "Reported on 10.15.2024"],
    ["a US date with a two-digit year", "Reported on 10/15/24"],
    ["a date after a word between it and account", "Account opened on 2024-03-15"],
    ["an amount after the word account", "The account shows $12,345.67 owed"],
    ["years after the word loan", "My student loan 2015-2019 was forgiven"],
  ])("lets through %s", (_label, text) => {
    expect(findIdentifyingText(reason(text), SENDER)).toBeNull();
  });

  it.each([
    ["as the profile spells it", "Ada Q. Lovelace opened it"],
    ["in other capitals and spacing", "ADA  q lovelace opened it"],
    ["without the middle initial", "I am Ada Lovelace"],
    ["before a possessive", "it is Ada Lovelace's account"],
    ["with the surname first", "Lovelace, Ada disputes it"],
  ])("refuses the sender's name %s", (_label, text) => {
    expect(findIdentifyingText(reason(text), SENDER)).toBe(NAME);
  });

  it("refuses the sender's name written in full-width letters", () => {
    expect(findIdentifyingText(reason("Ａｄａ Ｌｏｖｅｌａｃｅ opened it"), SENDER)).toBe(NAME);
  });

  it("reads a profile saved in full-width letters as the letters they stand for", () => {
    const wide = { fullName: "Ａｄａ Ｌｏｖｅｌａｃｅ", address: "１２ Ａｎａｌｙｔｉｃａｌ Ｒｏｗ\nLondon, KY 40741" };

    expect(findIdentifyingText(reason("Ada Lovelace opened it"), wide)).toBe(NAME);
    expect(findIdentifyingText(reason("I live at 12 Analytical Row"), wide)).toBe(ADDRESS);
  });

  it("refuses a two-word name as the profile spells it", () => {
    const sender = { ...SENDER, fullName: "Quinn Example" };

    expect(findIdentifyingText(reason("quinn example never opened it"), sender)).toBe(NAME);
  });

  it.each([
    ["saved surname first, written first name first", "Lovelace, Ada", "I am Ada Lovelace"],
    ["saved with a suffix, written without it", "Martin Lovelace, Jr.", "Martin Lovelace never opened it"],
  ])("refuses a name %s", (_label, fullName, text) => {
    expect(findIdentifyingText(reason(text), { ...SENDER, fullName })).toBe(NAME);
  });

  it("lets through one word of the sender's name on its own, which ordinary words share", () => {
    const sender = { ...SENDER, fullName: "Mark Price" };

    expect(
      findIdentifyingText(reason("The price on the statement was wrong, so mark it disputed"), sender),
    ).toBeNull();
  });

  // A name saved as punctuation has no words; an empty pattern would match any text.
  it("refuses nothing as the name when the profile's name has no words", () => {
    const sender = { ...SENDER, fullName: " . " };

    expect(findIdentifyingText(reason("Reported late, then paid in full."), sender)).toBeNull();
  });

  it("does not take a longer word for the sender's name", () => {
    expect(findIdentifyingText(reason("Ada Lovelaceville Bank reported it"), SENDER)).toBeNull();
  });

  it.each([
    ["the street line", "I live at 12 analytical row"],
    ["the apartment line", "mail goes to Apt 3"],
  ])("refuses %s of the sender's address", (_label, text) => {
    expect(findIdentifyingText(reason(text), SENDER)).toBe(ADDRESS);
  });

  it.each([
    ["after it", "They wrote to Apt 30 instead"],
    ["before it", "They wrote to 112 Analytical Row instead"],
  ])("does not take a longer number %s for a part of the sender's address", (_label, text) => {
    expect(findIdentifyingText(reason(text), SENDER)).toBeNull();
  });

  it("reads the street of an address saved with blank lines and a trailing comma", () => {
    const untidy = { ...SENDER, address: "12 Analytical Row,\n\nLondon, KY 40741,\n" };

    expect(findIdentifyingText(reason("I live at 12 Analytical Row"), untidy)).toBe(ADDRESS);
    expect(findIdentifyingText(reason("Reported late, then paid in full."), untidy)).toBeNull();
  });

  it("reads an address saved on one line a part at a time", () => {
    const oneLine = { ...SENDER, address: "12 Analytical Row, London, KY 40741" };

    expect(findIdentifyingText(reason("I live at 12 Analytical Row"), oneLine)).toBe(ADDRESS);
  });

  it.each([
    ["a PO box written without its dots", "P.O. Box 12345\nLondon, KY 40741", "Statements were mailed to PO Box 12345"],
    ["a PO box written with its dots", "PO Box 12345\nLondon, KY 40741", "Statements were mailed to P.O. Box 12345"],
    ["a street written without its abbreviation's full stop", "123 Main St.\nSpringfield, IL 62701", "I live at 123 Main St"],
    ["the street of an address saved on one line without commas", "12 Analytical Row Apt 3 London KY 40741", "Statements went to 12 Analytical Row"],
    ["a street suffix abbreviated in the text", "123 Main Street\nSpringfield, IL 62701", "I live at 123 Main St"],
    ["a street suffix spelled out in the text", "123 Main St.\nSpringfield, IL 62701", "I live at 123 Main Street"],
    ["an apartment spelled out in the text", "12 Analytical Row\nApt 3", "mail goes to Apartment 3"],
    ["a direction abbreviated in the text", "12 North Elm Avenue\nSpringfield, IL 62701", "I live at 12 N Elm Ave"],
    ["a street line of short words", "100 E 5th St\nSpringfield, IL 62701", "I live at 100 East 5th Street"],
  ])("refuses %s", (_label, address, text) => {
    expect(findIdentifyingText(reason(text), { ...SENDER, address })).toBe(ADDRESS);
  });

  // The address is the user's to choose, and patterns are built from it: one
  // that backtracked would hold the server for minutes on a single request.
  it("checks text against an address of punctuation in time that grows with the text", () => {
    const sender = { ...SENDER, address: `1 ${". ".repeat(11)}abc` };
    const started = performance.now();

    expect(findIdentifyingText(reason(`1${".".repeat(DOTS)}abx`), sender)).toBeNull();
    expect(performance.now() - started).toBeLessThan(250);
  });

  // A reason may hold 2,000 characters; a pattern that tried every split of a
  // field of spaces took 1.8 s on one, 13 s on 4,000.
  it("checks a field of spaces after the word account in time that grows with the text", () => {
    const started = performance.now();

    expect(findIdentifyingText(reason(`account${" ".repeat(1993)}x`), SENDER)).toBeNull();
    expect(findIdentifyingText(reason(`account number${" ".repeat(1986)}x`), SENDER)).toBeNull();
    expect(performance.now() - started).toBeLessThan(250);
  });

  it("names the first field that carries one, and skips a field left out", () => {
    expect(
      findIdentifyingText(
        [
          { label: "The item type", value: undefined },
          { label: "The description", value: "Capital One, 30 days late" },
          { label: "The reason", value: "Call me at 555-123-4567" },
          { label: "The context", value: "I am Ada Lovelace" },
        ],
        SENDER,
      ),
    ).toBe(NUMBER);
  });
});

describe("lastFourDigits", () => {
  it.each([
    ["4821", "4821"],
    ["****4821", "4821"],
    ["4111 1111 1111 4821", "4821"],
    ["XXXX-XXXX-4821", "4821"],
  ])("keeps the last four digits of %s", (input, expected) => {
    expect(lastFourDigits(input)).toBe(expected);
  });

  it.each(["", "482", "48a1", "****"])(
    "has nothing to keep from %p",
    (input) => {
      expect(lastFourDigits(input)).toBeNull();
    },
  );
});

describe("calendar dates", () => {
  // West of UTC, where formatting a UTC-midnight date in local time names the
  // day before. Pinned so the test means the same on a machine set to UTC.
  const zone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "America/Los_Angeles";
  });
  afterAll(() => {
    process.env.TZ = zone;
  });

  it("formats a calendar date in words, on the day it names", () => {
    expect(formatCalendarDate("2024-01-01")).toBe("January 1, 2024");
    expect(formatCalendarDate("2024-06-15")).toBe("June 15, 2024");
  });

  it.each(["2024-06-15", "2024-02-29"])("accepts %s", (value) => {
    expect(isCalendarDate(value)).toBe(true);
  });

  it.each(["2023-02-29", "2024-13-01", "2024-6-15", "2024-06-15T00:00:00Z", ""])(
    "refuses %p",
    (value) => {
      expect(isCalendarDate(value)).toBe(false);
    },
  );

  it("names today in UTC", () => {
    expect(todayInUtc(new Date("2026-10-23T23:30:00Z"))).toBe("2026-10-23");
  });

  it("names the user's own day, which west of UTC is still yesterday in UTC terms", () => {
    // 03:30 UTC on the 24th is 20:30 on the 23rd in Los Angeles.
    const now = new Date("2026-10-24T03:30:00Z");
    expect(localCalendarDate(now)).toBe("2026-10-23");
    expect(todayInUtc(now)).toBe("2026-10-24");
  });

  it("pads a single-digit month and day", () => {
    expect(localCalendarDate(new Date(2026, 0, 5, 9, 0))).toBe("2026-01-05");
  });
});

describe("isLetterDate", () => {
  // The dates in use somewhere at a given instant run from UTC-12 to UTC+14.
  it("accepts the dates in use somewhere late in the UTC day", () => {
    const now = new Date("2026-10-23T23:30:00Z");
    expect(isLetterDate("2026-10-23", now)).toBe(true);
    expect(isLetterDate("2026-10-24", now)).toBe(true);
    expect(isLetterDate("2026-10-22", now)).toBe(false);
    expect(isLetterDate("2026-10-25", now)).toBe(false);
  });

  it("accepts the dates in use somewhere early in the UTC day", () => {
    const now = new Date("2026-10-23T05:00:00Z");
    expect(isLetterDate("2026-10-22", now)).toBe(true);
    expect(isLetterDate("2026-10-23", now)).toBe(true);
    expect(isLetterDate("2026-10-24", now)).toBe(false);
  });

  it("follows UTC+14 into tomorrow and UTC-12 out of yesterday", () => {
    // Kiribati reaches the next day at 10:00 UTC; Baker Island leaves the
    // previous one at 12:00 UTC.
    expect(isLetterDate("2026-10-24", new Date("2026-10-23T10:30:00Z"))).toBe(true);
    expect(isLetterDate("2026-10-24", new Date("2026-10-23T09:30:00Z"))).toBe(false);
    expect(isLetterDate("2026-10-22", new Date("2026-10-23T11:30:00Z"))).toBe(true);
    expect(isLetterDate("2026-10-22", new Date("2026-10-23T12:30:00Z"))).toBe(false);
  });

  it("refuses something that is not a calendar date", () => {
    expect(isLetterDate("2026-02-30", new Date("2026-02-28T12:00:00Z"))).toBe(false);
    expect(isLetterDate("today", new Date())).toBe(false);
  });
});
