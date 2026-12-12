import {
  TEMPLATE_CATEGORIES,
  type DisputeTemplate,
  type TemplateCategory,
} from "@/lib/prompts/dispute-templates";
import type { LetterInput } from "@/lib/letters/letter-inputs";

/**
 * The template shape the clients read (ADR-0020), served by
 * /api/disputes/templates and /api/disputes/templates/[id].
 *
 * Until 2026-10-24 those routes served a second catalogue
 * (src/lib/disputes/letter-templates.ts) whose ids no letter route knew, so
 * every mobile template letter 404'd, and the mobile screen built a letter on
 * the device instead. The letter's text is not sent: the route fills it, frame
 * included, from what the template declares here.
 *
 * CARRIED, NOT ENDORSED: `successRate` is nothing anyone measured (SF-09).
 */
export interface DisputeTemplateDTO {
  id: string;
  name: string;
  category: { id: string; name: string };
  scenario: string;
  description: string;
  successRate: number;
  tone: DisputeTemplate["tone"];
  fcraSection: string[];
  additionalLaws: string[];
  requiredDocuments: string[];
  bestPractices: string[];
  whenToUse: string[];
  whenNotToUse: string[];
  /** What the letter is filled from; the clients build their forms from it. */
  letter: {
    inputs: LetterInput[];
    /** The letter names the account by its last four digits, sent as `accountNumber`. */
    referencesAccount: boolean;
    /** The input that names the disputed item; a dispute saved with the letter is titled with it. */
    itemInput: string;
  };
}

function categoryOf(template: DisputeTemplate): TemplateCategory {
  const category = TEMPLATE_CATEGORIES.find((c) => c.templates.includes(template.id));
  if (!category) throw new Error(`Template ${template.id} belongs to no category`);
  return category;
}

export function toDisputeTemplateDTO(t: DisputeTemplate): DisputeTemplateDTO {
  const category = categoryOf(t);
  return {
    id: t.id,
    name: t.name,
    category: { id: category.id, name: category.name },
    scenario: t.scenario,
    description: t.description,
    successRate: t.successRate,
    tone: t.tone,
    fcraSection: t.fcraSection,
    additionalLaws: t.additionalLaws ?? [],
    requiredDocuments: t.requiredDocuments,
    bestPractices: t.bestPractices,
    whenToUse: t.whenToUse,
    whenNotToUse: t.whenNotToUse,
    letter: {
      inputs: t.inputs,
      referencesAccount: t.template.includes("[ACCOUNT_LAST4]"),
      itemInput: t.itemInput,
    },
  };
}
