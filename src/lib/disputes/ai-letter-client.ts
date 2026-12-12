/**
 * The browser's side of POST /api/disputes/generate in AI mode (ADR-0019):
 * what a request carries and how its answer is read. The dispute form and the
 * /ai-tools letter writer both ask through here, so neither drifts from the
 * route on its own.
 *
 * Who signs the letter is not part of the request: the route signs it from the
 * profile, and answers 422 `profile_incomplete` when it cannot.
 */
import type { Bureau } from "@/types/credit-bureau";
import { localCalendarDate } from "@/lib/letters/letter-parts";

export interface AiLetterRequest {
  bureau: Bureau;
  itemDescription: string;
  itemType?: string;
  reason: string;
  additionalContext?: string;
  /** Printed as "account ending in"; the route never sends it to the model. */
  accountLast4?: string;
  reviewCompliance?: boolean;
}

export interface ComplianceReview {
  compliant: boolean;
  issues: string[];
  recommendations: string[];
  riskLevel: "low" | "medium" | "high";
}

export type AiLetterAnswer =
  | { written: true; letter: string; review: ComplianceReview | null }
  | { written: false; message: string; needsProfile: boolean };

export const COULD_NOT_WRITE = "We couldn't write your letter. Try again.";

interface LetterEnvelope {
  success?: unknown;
  data?: { disputeLetter?: unknown; complianceReview?: unknown } | null;
  error?: unknown;
  reason?: unknown;
}

const RISK_LEVELS = ["low", "medium", "high"] as const;

/** A string with something in it: a blank letter is no letter, a blank error no reason. */
function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function readReview(value: unknown): ComplianceReview | null {
  if (typeof value !== "object" || value === null) return null;
  const { compliant, issues, recommendations, risk_level } = value as Record<string, unknown>;
  const riskLevel = RISK_LEVELS.find((level) => level === risk_level);
  if (typeof compliant !== "boolean" || !isTextList(issues) || !isTextList(recommendations)) {
    return null;
  }
  // A blank entry lists nothing: shown, it is an empty bullet.
  return riskLevel
    ? { compliant, issues: issues.filter(isText), recommendations: recommendations.filter(isText), riskLevel }
    : null;
}

export async function requestAiLetter(request: AiLetterRequest): Promise<AiLetterAnswer> {
  try {
    const response = await fetch("/api/disputes/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Empty optional fields are left out rather than sent blank.
      body: JSON.stringify({
        mode: "ai",
        bureau: request.bureau,
        itemType: request.itemType || undefined,
        itemDescription: request.itemDescription,
        reason: request.reason,
        additionalContext: request.additionalContext?.trim() || undefined,
        accountNumber: request.accountLast4 || undefined,
        // The user's own day, which the route accepts within UTC-12..+14.
        letterDate: localCalendarDate(new Date()),
        reviewCompliance: request.reviewCompliance || undefined,
      }),
    });
    const body = (await response.json()) as LetterEnvelope;
    const letter = body.data?.disputeLetter;
    // The route's letter comes with `success: true`; an answer that says otherwise is not one.
    if (response.ok && body.success === true && isText(letter)) {
      return { written: true, letter, review: readReview(body.data?.complianceReview) };
    }
    return {
      written: false,
      message: isText(body.error) ? body.error : COULD_NOT_WRITE,
      needsProfile: body.reason === "profile_incomplete",
    };
  } catch {
    // No answer, or one that is not the route's JSON.
    return { written: false, message: COULD_NOT_WRITE, needsProfile: false };
  }
}
