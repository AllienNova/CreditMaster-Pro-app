/**
 * The dispute letter templates: what a user mails (ADR-0020).
 *
 * Until 2026-10-24 the first five templates carried `?` where `§` and the
 * bullets belong (55 citations such as "?611(a)", 27 bullet lines) from the
 * day the file was added, and the hard-inquiry letter carried
 * "XXX-XX-[LAST_4_SSN]", a placeholder its list did not declare, so the route
 * never reported it missing and it reached the user as text. The client also
 * filled the user's name and address, and seven templates printed the full
 * account number.
 */
import {
  ALL_DISPUTE_TEMPLATES,
  TEMPLATE_CATEGORIES,
  TEMPLATE_FRAME_KEYS,
  type DisputeTemplate,
} from "../dispute-templates";

const cases = ALL_DISPUTE_TEMPLATES.map((t) => [t.id, t] as const);
const FRAME: readonly string[] = TEMPLATE_FRAME_KEYS;

function textOf(t: DisputeTemplate): string {
  return [
    t.template,
    t.name,
    t.scenario,
    t.description,
    ...t.fcraSection,
    ...(t.additionalLaws ?? []),
    ...t.requiredDocuments,
    ...t.bestPractices,
    ...t.whenToUse,
    ...t.whenNotToUse,
  ].join("\n");
}

function keysIn(text: string): string[] {
  return [...new Set([...text.matchAll(/\[([A-Z0-9_]+)\]/g)].map((m) => m[1]))];
}

describe.each(cases)("template %s", (_id, t) => {
  it("cites sections with a section sign, never a question mark", () => {
    expect(textOf(t).match(/\?\s?\d{3}/g)).toBeNull();
  });

  it("starts no line with a question mark where a bullet belongs", () => {
    expect(t.template.match(/^\s*\?/gm)).toBeNull();
  });

  // The user mails this text: a court holding it cannot name is one they cannot defend.
  it("cites the statute, never a court decision", () => {
    expect(textOf(t)).not.toMatch(/ v\. |case law|Supreme Court|Circuit Court|courts? (?:have|has) held/i);
  });

  it("reads exactly its declared inputs and the keys the route fills", () => {
    const read = keysIn(t.template);
    const declared = t.inputs.map((input) => input.key);

    expect(read.filter((key) => !declared.includes(key) && !FRAME.includes(key))).toEqual([]);
    expect(declared.filter((key) => !read.includes(key))).toEqual([]);
  });

  it("asks the user for nothing the route fills, and names the account by its last four digits", () => {
    for (const input of t.inputs) expect(FRAME).not.toContain(input.key);
    expect(t.template).not.toMatch(/\[(ACCOUNT_NUMBER|CITY_STATE_ZIP|BUREAU_NAME)\]/);
  });

  // A line that can be left out holds nothing else to fill: dropping it loses
  // no input the user gave.
  it("holds each input it can do without on a line of its own", () => {
    const droppable = [...t.inputs.filter((input) => !input.required).map((input) => input.key), "ACCOUNT_LAST4"];
    for (const line of t.template.split("\n")) {
      const keys = keysIn(line);
      if (keys.some((key) => droppable.includes(key))) expect(keys).toHaveLength(1);
    }
  });

  // A saved dispute is titled with this input, so it must be one the user always gives.
  it("names the disputed item with one of its required inputs", () => {
    expect(t.inputs.find((input) => input.key === t.itemInput)?.required).toBe(true);
  });

  it("labels each input and gives it a limit", () => {
    for (const input of t.inputs) {
      expect(input.label.length).toBeGreaterThan(0);
      expect(input.maxLength).toBeGreaterThan(0);
    }
  });

  it("belongs to exactly one category", () => {
    expect(TEMPLATE_CATEGORIES.filter((c) => c.templates.includes(t.id))).toHaveLength(1);
  });
});

it("starts every letter with the sender, the date and the bureau's dispute address", () => {
  for (const t of ALL_DISPUTE_TEMPLATES) {
    expect(t.template.startsWith("[YOUR_NAME]\n[YOUR_ADDRESS]\n[DATE]\n\n[BUREAU_ADDRESS]\n")).toBe(true);
  }
});

it("cites the FCRA section of the hard-inquiry letter as written in the statute", () => {
  const inquiry = ALL_DISPUTE_TEMPLATES.find((t) => t.id === "unauthorized_hard_inquiry");

  expect(inquiry?.template).toContain("specifically §611(a), to dispute");
  expect(inquiry?.template).toContain("• Inquiry Date: [INQUIRY_DATE]");
});
