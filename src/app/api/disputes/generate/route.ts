/**
 * Dispute letter generation, in three modes:
 * - ai: a letter to one bureau whose body a model writes from the dispute
 * - template: one of the fixed letters in src/lib/prompts/dispute-templates.ts,
 *   filled from its declared inputs; no model is called and nothing is charged
 * - strategy: one of the strategies in src/lib/disputes/advanced-strategies.ts,
 *   to a bureau or a company; a model writes the body from its declared inputs
 * A response that a model wrote names the model.
 *
 * It writes a letter; it files nothing. Until 2026-10-23 every mode also saved
 * a dispute, as Experian when the caller named no bureau, so the dispute form
 * (which generates, then submits to POST /api/disputes) filed two disputes for
 * one, the first on the wrong bureau, and the /ai-tools generator filed one the
 * user never asked for. A dispute is created where the user saves it.
 *
 * AI letters follow ADR-0019: the model writes only the body, from the dispute
 * alone; the letter is signed from the profile and addressed to the bureau's
 * dispute address here. Until 2026-10-24 ai mode sent the caller's name,
 * address and account number to the model and asked for the whole letter.
 * Strategy letters follow ADR-0020: each strategy declares its recipient,
 * reference line and inputs, and its body is written from those alone.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAIOrchestrator } from "@/lib/ai-orchestrator";
import {
  ALL_DISPUTE_TEMPLATES,
  getTemplateById,
  type DisputeTemplate,
} from "@/lib/prompts/dispute-templates";
import {
  ALL_ADVANCED_STRATEGIES,
  getStrategyById,
  RECIPIENT_ADDRESS_MAX_LENGTH,
  type AdvancedStrategy,
} from "@/lib/disputes/advanced-strategies";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { creditService, CREDIT_COSTS } from "@/lib/credits";
import {
  BUREAU_DISPUTE_ADDRESSES,
  BUREAU_NAMES,
} from "@/lib/credit-bureau/dispute-addresses";
import {
  loadMailingIdentity,
  type MailingIdentityField,
} from "@/lib/credit-repair/mailing-identity";
import { AI_LETTER_LIMITS } from "@/lib/disputes/ai-letter-limits";
import { composeDisputeLetter, composeLetter } from "@/lib/disputes/dispute-letter";
import { readLetterInputs } from "@/lib/letters/letter-inputs";
import {
  findBodyProblem,
  findIdentifyingText,
  formatCalendarDate,
  isLetterDate,
  lastFourDigits,
  todayInUtc,
} from "@/lib/letters/letter-parts";

/** Every letter this route writes goes to one recipient, so each costs one letter. */
const LETTER_ACTION = "dispute_letter_single";

function badRequest(error: string) {
  return NextResponse.json({ success: false, error }, { status: 400 });
}

/** A 402 when the user cannot pay for the letter, otherwise null. */
async function creditRefusal(userId: string) {
  const required = CREDIT_COSTS[LETTER_ACTION];
  if (await creditService.checkSufficientCredits(userId, required)) return null;
  return NextResponse.json(
    {
      success: false,
      error: "Insufficient credits",
      code: "INSUFFICIENT_CREDITS",
      required,
      action: LETTER_ACTION,
    },
    { status: 402 },
  );
}

const BAD_LETTER_DATE = "letterDate must be today's date where you are, as YYYY-MM-DD";
const BAD_ACCOUNT_DIGITS = "Enter the last four digits of the account number";

/** The letter's date: the user's own day, or today in UTC; null when it is not today anywhere. */
function letterDateOf(given: string | undefined, now: Date): string | null {
  const letterDate = given ?? todayInUtc(now);
  return isLetterDate(letterDate, now) ? letterDate : null;
}

/** The account's last four digits; undefined when none was given, null when it has fewer than four. */
function accountLast4Of(given: string | undefined): string | null | undefined {
  const account = given?.trim();
  return account ? lastFourDigits(account) : undefined;
}

// ============================================================================
// MAIN POST HANDLER
// ============================================================================

export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return badRequest("Request body must be JSON");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return badRequest("Request body must be a JSON object");
  }
  const body = parsed as Record<string, unknown>;

  // `await` is required so handler rejections are caught by the try/catch and
  // returned as 500 instead of escaping as unhandled rejections.
  try {
    switch (body.mode ?? "ai") {
      case "template":
        // Template mode is free: no model is called.
        return await handleTemplateGeneration(body, user.id);
      case "strategy":
        return await handleStrategyGeneration(body, user.id);
      case "ai":
      default:
        return await handleAIGeneration(body, user.id);
    }
  } catch (error) {
    // Logged, not answered: the message can carry the database's or the
    // model provider's words.
    console.error("Dispute generation error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to generate dispute letter" },
      { status: 500 },
    );
  }
});

// ============================================================================
// AI-POWERED GENERATION (ADR-0019)
// ============================================================================

const BUREAUS = ["experian", "equifax", "transunion"] as const;

const AiDisputeRequest = z.object({
  bureau: z.enum(BUREAUS, {
    error: "bureau must be experian, equifax or transunion",
  }),
  itemDescription: z
    .string({ error: "itemDescription is required" })
    .trim()
    .min(1, { error: "itemDescription is required" })
    .max(AI_LETTER_LIMITS.itemDescription, {
      error: `itemDescription must be ${AI_LETTER_LIMITS.itemDescription} characters or fewer`,
    }),
  itemType: z
    .string({ error: "itemType must be text" })
    .trim()
    .max(AI_LETTER_LIMITS.itemType, {
      error: `itemType must be ${AI_LETTER_LIMITS.itemType} characters or fewer`,
    })
    .optional(),
  reason: z
    .string({ error: "reason is required" })
    .trim()
    .min(1, { error: "reason is required" })
    .max(AI_LETTER_LIMITS.reason, {
      error: `reason must be ${AI_LETTER_LIMITS.reason} characters or fewer`,
    }),
  additionalContext: z
    .string({ error: "additionalContext must be text" })
    .trim()
    .max(AI_LETTER_LIMITS.additionalContext, {
      error: `additionalContext must be ${AI_LETTER_LIMITS.additionalContext} characters or fewer`,
    })
    .optional(),
  accountNumber: z.string({ error: "accountNumber must be text" }).optional(),
  letterDate: z
    .string({ error: "letterDate must be a date as YYYY-MM-DD" })
    .optional(),
  reviewCompliance: z
    .boolean({ error: "reviewCompliance must be true or false" })
    .optional(),
});

const PROFILE_FIELD_NAMES: Record<MailingIdentityField, string> = {
  full_name: "full name",
  address: "address",
};

function profileIncomplete(missing: MailingIdentityField[]) {
  const names = missing.map((field) => PROFILE_FIELD_NAMES[field]).join(" and ");
  return NextResponse.json(
    {
      success: false,
      error: `A dispute letter is signed with your full name and carries your address as its return address. Add your ${names} in Settings → Profile.`,
      reason: "profile_incomplete",
      missing,
    },
    { status: 422 },
  );
}

async function handleAIGeneration(body: Record<string, unknown>, userId: string) {
  const parsed = AiDisputeRequest.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error.issues[0].message);
  const input = parsed.data;

  const letterDate = letterDateOf(input.letterDate, new Date());
  if (!letterDate) return badRequest(BAD_LETTER_DATE);
  const accountLast4 = accountLast4Of(input.accountNumber);
  if (accountLast4 === null) return badRequest(BAD_ACCOUNT_DIGITS);

  // Nothing is charged or generated for a profile that cannot sign the letter.
  const identity = await loadMailingIdentity(userId);
  if (!identity.complete) return profileIncomplete(identity.missing);
  const identifying = findIdentifyingText(
    [
      { label: "The item description", value: input.itemDescription },
      { label: "The item type", value: input.itemType },
      { label: "The reason", value: input.reason },
      { label: "The extra context", value: input.additionalContext },
    ],
    identity.identity,
  );
  if (identifying) return badRequest(identifying);

  // The letter goes to one bureau, so it costs one letter.
  const refused = await creditRefusal(userId);
  if (refused) return refused;

  const orchestrator = getAIOrchestrator();
  const { body: letterBody, model } = await orchestrator.generateDisputeLetterBody({
    bureauName: BUREAU_NAMES[input.bureau],
    itemDescription: input.itemDescription,
    itemType: input.itemType || undefined,
    reason: input.reason,
    additionalContext: input.additionalContext || undefined,
  });
  const problem = findBodyProblem(letterBody);
  if (problem) {
    throw new Error(`The generated dispute letter was not usable: ${problem}`);
  }

  // The review reads the body: the composed letter carries the identity.
  const complianceReview = input.reviewCompliance
    ? await orchestrator.reviewCompliance(letterBody, "dispute_letter")
    : undefined;

  const disputeLetter = composeDisputeLetter({
    sender: identity.identity,
    letterDate,
    bureau: input.bureau,
    accountLast4: accountLast4 ?? null,
    body: letterBody,
  });

  try {
    await creditService.deductCredits(userId, LETTER_ACTION, {
      mode: "ai",
      bureau: input.bureau,
    });
  } catch (deductErr) {
    console.error("[Credits] Failed to deduct for dispute generation:", deductErr);
  }

  return NextResponse.json({
    success: true,
    data: {
      disputeLetter,
      mode: "ai",
      model,
      complianceReview,
      timestamp: new Date().toISOString(),
    },
  });
}

// ============================================================================
// TEMPLATE-BASED GENERATION (ADR-0020)
// ============================================================================

const TemplateLetterRequest = z.object({
  templateId: z
    .string({ error: "templateId is required" })
    .trim()
    .min(1, { error: "templateId is required" }),
  // Read against the template's declared inputs by readLetterInputs.
  variables: z.unknown(),
  bureau: z
    .enum(BUREAUS, { error: "bureau must be experian, equifax or transunion" })
    .optional(),
  accountNumber: z.string({ error: "accountNumber must be text" }).optional(),
  letterDate: z
    .string({ error: "letterDate must be a date as YYYY-MM-DD" })
    .optional(),
});

const TEMPLATE_KEY = /\[([A-Z0-9_]+)\]/g;

/**
 * The template's text with every key filled. A line holding a key with no
 * value (an optional input left blank, or the account's last four digits
 * when none were given) is left out rather than printed as a blank.
 */
function fillTemplate(template: DisputeTemplate, values: Record<string, string>): string {
  return template.template
    .split("\n")
    .filter((line) => [...line.matchAll(TEMPLATE_KEY)].every(([, key]) => values[key] !== undefined))
    .join("\n")
    .replace(TEMPLATE_KEY, (_match, key: string) => values[key]);
}

async function handleTemplateGeneration(body: Record<string, unknown>, userId: string) {
  const parsed = TemplateLetterRequest.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error.issues[0].message);
  const input = parsed.data;

  const template = getTemplateById(input.templateId);
  if (!template) {
    return NextResponse.json(
      { success: false, error: `Template not found: ${input.templateId}` },
      { status: 404 },
    );
  }
  const read = readLetterInputs(template.inputs, input.variables ?? {});
  if (!read.ok) return badRequest(read.error);
  if (!input.bureau) {
    return badRequest("bureau is required: the letter goes to the bureau's dispute address");
  }
  const letterDate = letterDateOf(input.letterDate, new Date());
  if (!letterDate) return badRequest(BAD_LETTER_DATE);
  const accountLast4 = accountLast4Of(input.accountNumber);
  if (accountLast4 === null) return badRequest(BAD_ACCOUNT_DIGITS);

  // Signed and addressed from the profile, like every letter (ADR-0019).
  const identity = await loadMailingIdentity(userId);
  if (!identity.complete) return profileIncomplete(identity.missing);

  const disputeLetter = fillTemplate(template, {
    ...read.values,
    YOUR_NAME: identity.identity.fullName,
    YOUR_ADDRESS: identity.identity.address,
    DATE: formatCalendarDate(letterDate),
    BUREAU_ADDRESS: BUREAU_DISPUTE_ADDRESSES[input.bureau],
    ...(accountLast4 && { ACCOUNT_LAST4: accountLast4 }),
  });

  return NextResponse.json({
    success: true,
    data: {
      disputeLetter,
      mode: "template",
      template: { id: template.id, name: template.name },
      timestamp: new Date().toISOString(),
    },
  });
}

// ============================================================================
// STRATEGY-BASED GENERATION (ADR-0020)
// ============================================================================

const StrategyLetterRequest = z.object({
  strategyId: z
    .string({ error: "strategyId is required" })
    .trim()
    .min(1, { error: "strategyId is required" }),
  // Read against the strategy's declared inputs by readLetterInputs.
  variables: z.unknown(),
  bureau: z
    .enum(BUREAUS, { error: "bureau must be experian, equifax or transunion" })
    .optional(),
  recipientAddress: z.string({ error: "recipientAddress must be text" }).optional(),
  accountNumber: z.string({ error: "accountNumber must be text" }).optional(),
  letterDate: z
    .string({ error: "letterDate must be a date as YYYY-MM-DD" })
    .optional(),
});
type StrategyLetterInput = z.infer<typeof StrategyLetterRequest>;

type Recipient =
  | { ok: true; block: string; bureauName?: string }
  | { ok: false; error: string };

/**
 * Who the letter is mailed to. A bureau letter goes to the bureau's dispute
 * address; a company letter to the company its input names, at the address
 * the user gives, which only the frame reads.
 */
function recipientOf(
  strategy: AdvancedStrategy,
  input: StrategyLetterInput,
  values: Record<string, string>,
): Recipient {
  if (strategy.recipient.kind === "bureau") {
    if (input.recipientAddress !== undefined) {
      return { ok: false, error: "recipientAddress is not read: this letter goes to the bureau's dispute address" };
    }
    if (!input.bureau) return { ok: false, error: "bureau is required: this letter goes to a credit bureau" };
    return { ok: true, block: BUREAU_DISPUTE_ADDRESSES[input.bureau], bureauName: BUREAU_NAMES[input.bureau] };
  }
  const { role, nameInput } = strategy.recipient;
  if (input.bureau !== undefined) return { ok: false, error: `bureau is not read: this letter goes to the ${role}` };
  const address = input.recipientAddress?.trim();
  if (!address) return { ok: false, error: `recipientAddress is required: the ${role}'s mailing address` };
  if (address.length > RECIPIENT_ADDRESS_MAX_LENGTH) {
    return { ok: false, error: `recipientAddress must be ${RECIPIENT_ADDRESS_MAX_LENGTH} characters or fewer` };
  }
  return { ok: true, block: `${values[nameInput]}\n${address}` };
}

async function handleStrategyGeneration(body: Record<string, unknown>, userId: string) {
  const parsed = StrategyLetterRequest.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error.issues[0].message);
  const input = parsed.data;

  const strategy = getStrategyById(input.strategyId);
  if (!strategy) {
    return NextResponse.json(
      { success: false, error: `Strategy not found: ${input.strategyId}` },
      { status: 404 },
    );
  }
  const read = readLetterInputs(strategy.inputs, input.variables ?? {});
  if (!read.ok) return badRequest(read.error);
  const recipient = recipientOf(strategy, input, read.values);
  if (!recipient.ok) return badRequest(recipient.error);
  const letterDate = letterDateOf(input.letterDate, new Date());
  if (!letterDate) return badRequest(BAD_LETTER_DATE);
  const accountLast4 = accountLast4Of(input.accountNumber);
  if (accountLast4 === null) return badRequest(BAD_ACCOUNT_DIGITS);

  // Nothing is charged or generated for a profile that cannot sign the letter.
  const identity = await loadMailingIdentity(userId);
  if (!identity.complete) return profileIncomplete(identity.missing);
  const identifying = findIdentifyingText(
    strategy.inputs.map((field) => ({ label: field.label, value: read.values[field.key] })),
    identity.identity,
  );
  if (identifying) return badRequest(identifying);

  const refused = await creditRefusal(userId);
  if (refused) return refused;

  const { body: letterBody, model } = await getAIOrchestrator().generateStrategyLetterBody({
    strategy,
    values: read.values,
    ...(recipient.bureauName && { bureauName: recipient.bureauName }),
  });
  const problem = findBodyProblem(letterBody);
  if (problem) {
    throw new Error(`The generated strategy letter was not usable: ${problem}`);
  }

  const disputeLetter = composeLetter({
    sender: identity.identity,
    letterDate,
    recipient: recipient.block,
    subject: strategy.subject,
    accountLast4: accountLast4 ?? null,
    body: letterBody,
  });

  try {
    await creditService.deductCredits(userId, LETTER_ACTION, {
      mode: "strategy",
      strategyId: strategy.id,
    });
  } catch (deductErr) {
    console.error("[Credits] Failed to deduct for strategy dispute generation:", deductErr);
  }

  return NextResponse.json({
    success: true,
    data: {
      disputeLetter,
      mode: "strategy",
      model,
      strategy: { id: strategy.id, name: strategy.name },
      timestamp: new Date().toISOString(),
    },
  });
}

// ============================================================================
// GET HANDLER - API Documentation
// ============================================================================

export const GET = withAuth(async () => {
  return NextResponse.json({
    message: "Enhanced Dispute Generation API",
    version: "2.0.0",
    modes: {
      ai: {
        description:
          "A dispute letter to one bureau: the model writes the body; it is signed with the name in the user's profile, and the address there is its return address",
        requiredFields: ["bureau", "itemDescription", "reason"],
        optionalFields: [
          "itemType",
          "accountNumber",
          "additionalContext",
          "letterDate",
          "reviewCompliance",
        ],
      },
      template: {
        description:
          "A fixed letter to a bureau, filled with the template's declared inputs (GET /api/disputes/templates); it is signed with the name in the user's profile, and the address there is its return address. No model is called.",
        requiredFields: ["templateId", "variables", "bureau"],
        optionalFields: ["accountNumber", "letterDate"],
        availableTemplates: ALL_DISPUTE_TEMPLATES.map((t) => ({
          id: t.id,
          name: t.name,
          scenario: t.scenario,
          successRate: t.successRate,
          tone: t.tone,
        })),
      },
      strategy: {
        description:
          "A strategy letter to a bureau or to a company: the model writes the body from the strategy's declared inputs (GET /api/disputes/strategies); it is signed with the name in the user's profile, and the address there is its return address",
        requiredFields: [
          "strategyId",
          "variables",
          "bureau, for a letter to a bureau, or recipientAddress, for a letter to a company",
        ],
        optionalFields: ["accountNumber", "letterDate"],
        availableStrategies: ALL_ADVANCED_STRATEGIES.map((s) => ({
          id: s.id,
          name: s.name,
          description: s.description,
          successRate: s.successRate,
          difficulty: s.difficulty,
          riskLevel: s.riskLevel,
        })),
      },
    },
  });
});
