/**
 * The template shape the clients read (ADR-0020). Each template's form, and
 * the title of a dispute saved with its letter, come from here.
 */
import { ALL_DISPUTE_TEMPLATES, type DisputeTemplate } from "@/lib/prompts/dispute-templates";
import { toDisputeTemplateDTO } from "../template-dto";

function catalogued(id: string): DisputeTemplate {
  const template = ALL_DISPUTE_TEMPLATES.find((t) => t.id === id);
  if (!template) throw new Error(`catalogue changed: ${id}`);
  return template;
}

it("declares what the letter is filled from, and not its text", () => {
  const dto = toDisputeTemplateDTO(catalogued("obsolete_debt"));

  expect(dto.category).toEqual({ id: "time_barred", name: "Time-Barred & Obsolete Debts" });
  expect(dto.letter.inputs.map((input) => input.key)).toEqual([
    "CREDITOR_NAME",
    "ORIGINAL_CREDITOR",
    "DOFD_DATE",
    "CURRENT_AGE_YEARS",
    "SSN_LAST_4",
  ]);
  expect(dto.letter.referencesAccount).toBe(true);
  expect(dto.letter.itemInput).toBe("CREDITOR_NAME");
  expect(dto).not.toHaveProperty("template");
});

it("carries every field the clients show, as the catalogue holds it", () => {
  const t = catalogued("paid_collection_reporting");

  expect(toDisputeTemplateDTO(t)).toEqual({
    id: "paid_collection_reporting",
    name: t.name,
    category: { id: "account_status", name: "Account Status Errors" },
    scenario: t.scenario,
    description: t.description,
    tone: t.tone,
    fcraSection: t.fcraSection,
    additionalLaws: t.additionalLaws,
    requiredDocuments: t.requiredDocuments,
    bestPractices: t.bestPractices,
    whenToUse: t.whenToUse,
    whenNotToUse: t.whenNotToUse,
    letter: { inputs: t.inputs, referencesAccount: true, itemInput: "COLLECTION_AGENCY" },
  });
  // Values a mapper could drop or zero without the comparison noticing.
  for (const field of [t.scenario, t.description, t.fcraSection, t.additionalLaws, t.requiredDocuments,
    t.bestPractices, t.whenToUse, t.whenNotToUse]) {
    expect(field?.length).toBeGreaterThan(0);
  }
  // No success figure is carried: the catalogue's were never measured (G-010).
  expect(toDisputeTemplateDTO(t)).not.toHaveProperty("successRate");
});

it("says a template that does not print the account's digits does not reference the account", () => {
  expect(toDisputeTemplateDTO(catalogued("mixed_credit_file")).letter.referencesAccount).toBe(false);
});

it("sends no additional laws as an empty list, never as a missing field", () => {
  const withoutLaws: DisputeTemplate = { ...catalogued("unauthorized_hard_inquiry"), additionalLaws: undefined };

  expect(toDisputeTemplateDTO(withoutLaws).additionalLaws).toEqual([]);
});

it("refuses a template that belongs to no category, rather than send it uncategorised", () => {
  expect(() => toDisputeTemplateDTO({ ...catalogued("obsolete_debt"), id: "uncatalogued" })).toThrow(
    "Template uncatalogued belongs to no category",
  );
});
