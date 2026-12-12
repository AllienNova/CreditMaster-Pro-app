/**
 * What each strategy letter is written from (ADR-0020): the server declares a
 * strategy's recipient, reference line and inputs, and its prompt reads only
 * those inputs.
 *
 * Until 2026-10-24 nothing tied a prompt to its inputs. The mobile screen kept
 * its own lists and sent 7 of the 25 keys the prompts read, so the model was
 * handed literal `{PLACEHOLDERS}`; only the first occurrence of a key was ever
 * filled; and two prompts sent the full account number to the model.
 */
import { ALL_ADVANCED_STRATEGIES, type AdvancedStrategy } from "../advanced-strategies";

function promptKeys(strategy: AdvancedStrategy): Set<string> {
  return new Set([...strategy.aiPrompt.matchAll(/\{([A-Z_]+)\}/g)].map((m) => m[1]));
}

describe.each(ALL_ADVANCED_STRATEGIES.map((s) => [s.id, s] as const))("strategy %s", (_id, s) => {
  // The model is told who the letter goes to: a bureau by name, a company by
  // its name input, which is declared and so read.
  it("reads exactly its declared inputs, and the bureau's name in every letter to a bureau", () => {
    const declared = s.inputs.map((input) => input.key);
    const derived = s.recipient.kind === "bureau" ? ["BUREAU_NAME"] : [];
    const keys = [...promptKeys(s)];

    expect(keys.filter((k) => !declared.includes(k) && !derived.includes(k))).toEqual([]);
    expect([...declared, ...derived].filter((k) => !keys.includes(k))).toEqual([]);
  });

  it("asks for nothing that identifies the consumer or the account", () => {
    for (const input of s.inputs) {
      expect(input.key).not.toMatch(/YOUR_|ACCOUNT_NUMBER|SSN|BIRTH|DOB|PHONE|EMAIL|ADDRESS/);
    }
    expect(s.aiPrompt).not.toMatch(/\{(YOUR_[A-Z_]+|ACCOUNT_NUMBER)\}/);
  });

  // A model asked for case law invents citations, and the user mails them.
  it("asks the model for no court case, only the statute", () => {
    expect(s.aiPrompt).not.toMatch(/ v\. |case law/i);
  });

  it("declares a reference line, and each input with a label and a limit", () => {
    expect(s.subject).toMatch(/^Re: \S/);
    for (const input of s.inputs) {
      expect(input.label.length).toBeGreaterThan(0);
      expect(input.maxLength).toBeGreaterThan(0);
      expect(input.maxLength).toBeLessThanOrEqual(2000);
    }
  });

  it("names a company it writes to from one of its own inputs", () => {
    const { recipient } = s;
    if (recipient.kind !== "company") return;
    expect(s.inputs.find((input) => input.key === recipient.nameInput)?.required).toBe(true);
  });
});

it("writes to a bureau, a furnisher, a collection agency or a creditor, as each strategy's law does", () => {
  const recipients = Object.fromEntries(
    ALL_ADVANCED_STRATEGIES.map((s) => [
      s.id,
      s.recipient.kind === "bureau" ? "bureau" : s.recipient.role,
    ]),
  );

  expect(recipients).toEqual({
    escalation_tactics: "bureau",
    mov_challenge: "bureau",
    furnisher_direct: "furnisher",
    procedural_violations: "bureau",
    debt_validation: "collection agency",
    bureau_negligence: "bureau",
    hybrid_goodwill: "creditor",
  });
});
