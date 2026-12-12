/**
 * Written instruction for a bureau pull (R-CR-01, FCRA 604(a)(2),
 * 15 U.S.C. 1681b(a)(2)).
 *
 * Every pull used to send `consumer_consent: true` and purpose
 * `ACCOUNT_REVIEW` as constants. Now the user's request writes one
 * credit_pull_consents row holding the exact instruction text shown, and the
 * pull consumes that row and takes its purpose from it. The purpose follows
 * the report type the user asked for.
 *
 * The instruction text is a draft pending counsel review (R-OWN-04); bump
 * PULL_INSTRUCTION_VERSION whenever it changes, since stored rows keep the
 * version they were signed under.
 */
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import type { Bureau, ReportType } from "./types";

export const PULL_INSTRUCTION_VERSION = "2026-12-12.v1";

export type PullPurpose = "consumer_report_review" | "credit_monitoring" | "credit_score_review";

const PURPOSE_BY_TYPE: Record<ReportType, PullPurpose> = {
  full: "consumer_report_review",
  monitoring: "credit_monitoring",
  score_only: "credit_score_review",
};

const TYPE_WORDS: Record<ReportType, string> = {
  full: "my full credit report",
  monitoring: "my credit report for monitoring",
  score_only: "my credit score",
};

const BUREAU_NAMES: Record<Bureau, string> = {
  experian: "Experian",
  equifax: "Equifax",
  transunion: "TransUnion",
};

export function purposeFor(reportType: ReportType): PullPurpose {
  return PURPOSE_BY_TYPE[reportType];
}

export function pullInstructionText(bureau: Bureau, reportType: ReportType): string {
  return (
    `I instruct Fynvita to obtain ${TYPE_WORDS[reportType]} from ${BUREAU_NAMES[bureau]} ` +
    "once, now, so that I can review it. This is my written instruction under the " +
    "Fair Credit Reporting Act, 15 U.S.C. 1681b(a)(2)."
  );
}

export interface PullInstructionInput {
  userId: string;
  bureau: Bureau;
  reportType: ReportType;
  userAgent: string | null;
}

/** Stores the instruction the user just accepted. Throws when it cannot. */
export async function recordPullInstruction(input: PullInstructionInput): Promise<void> {
  const { error } = await getServiceRoleClient()
    .from("credit_pull_consents")
    .insert({
      user_id: input.userId,
      bureau: input.bureau,
      report_type: input.reportType,
      purpose: purposeFor(input.reportType),
      instruction_version: PULL_INSTRUCTION_VERSION,
      instruction_text: pullInstructionText(input.bureau, input.reportType),
      user_agent: input.userAgent,
    });
  if (error) throw new Error(`credit_pull_consents insert failed: ${error.message}`);
}

export interface ConsumedConsent {
  consentId: string;
  purpose: PullPurpose;
}

/**
 * Marks one fresh, unused instruction for this pull as used and returns it, or
 * null when there is none. Throws when the store cannot answer.
 */
export async function consumePullConsent(
  userId: string,
  bureau: Bureau,
  reportType: ReportType,
): Promise<ConsumedConsent | null> {
  const { data, error } = await getServiceRoleClient().rpc("consume_credit_pull_consent", {
    p_user_id: userId,
    p_bureau: bureau,
    p_report_type: reportType,
  });
  if (error) throw new Error(`consume_credit_pull_consent failed: ${error.message}`);
  const row = Array.isArray(data) ? (data[0] as { consent_id?: unknown; purpose?: unknown } | undefined) : undefined;
  if (!row || typeof row.consent_id !== "string") return null;
  if (row.purpose !== purposeFor(reportType)) {
    throw new Error(`consent ${row.consent_id} purpose ${String(row.purpose)} does not match ${reportType}`);
  }
  return { consentId: row.consent_id, purpose: purposeFor(reportType) };
}
