/**
 * What a member's linked accounts say about credit age and credit mix.
 *
 * Only credit and loan accounts count: a checking account is not credit
 * history. An account with no opening date is left out of the age, because the
 * only other date on the row is the day it was linked.
 */

import { getServiceRoleClient } from "@/lib/supabase/service-role";

export interface AccountRow {
  account_type: string | null;
  account_subtype: string | null;
  opened_date: string | null;
}

export interface AccountFacts {
  installment: number;
  revolving: number;
  mortgage: number;
  creditAccounts: number;
  /** Accounts whose opening date is known. */
  datedAccounts: number;
  averageAgeYears: number | null;
  oldestAgeYears: number | null;
}

type CreditKind = "installment" | "revolving" | "mortgage";

const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;
const REVOLVING_TYPES = ["credit", "credit_card", "line_of_credit"];
const INSTALLMENT_TYPES = [
  "loan",
  "auto_loan",
  "student_loan",
  "personal_loan",
];
const MORTGAGE_TYPES = ["mortgage", "home_loan"];

function kindOf(row: AccountRow): CreditKind | null {
  const type = row.account_type ?? "";
  const subtype = row.account_subtype ?? "";
  if (MORTGAGE_TYPES.includes(type) || subtype.includes("mortgage")) {
    return "mortgage";
  }
  if (REVOLVING_TYPES.includes(type)) return "revolving";
  if (INSTALLMENT_TYPES.includes(type)) {
    return subtype === "line of credit" ? "revolving" : "installment";
  }
  return null;
}

function ageInYears(openedDate: string | null, now: number): number | null {
  if (!openedDate) return null;
  const age = (now - new Date(openedDate).getTime()) / MS_PER_YEAR;
  return Number.isFinite(age) && age >= 0 ? age : null;
}

export function summarizeAccounts(
  rows: AccountRow[],
  now: number = Date.now(),
): AccountFacts {
  const credit = rows.flatMap((row) => {
    const kind = kindOf(row);
    return kind ? [{ kind, age: ageInYears(row.opened_date, now) }] : [];
  });
  const ages = credit.flatMap(({ age }) => (age === null ? [] : [age]));
  const count = (kind: CreditKind) =>
    credit.filter((account) => account.kind === kind).length;

  return {
    installment: count("installment"),
    revolving: count("revolving"),
    mortgage: count("mortgage"),
    creditAccounts: credit.length,
    datedAccounts: ages.length,
    averageAgeYears: ages.length
      ? ages.reduce((sum, age) => sum + age, 0) / ages.length
      : null,
    oldestAgeYears: ages.length ? Math.max(...ages) : null,
  };
}

/** Throws when the read fails, so a failure never looks like "no accounts". */
export async function getAccountFacts(userId: string): Promise<AccountFacts> {
  // idor-audit: user-scoped — callers pass the id from withAuth.
  const { data, error } = await getServiceRoleClient()
    .from("financial_accounts")
    .select("account_type, account_subtype, opened_date")
    .eq("user_id", userId);
  if (error) throw error;
  return summarizeAccounts((data ?? []) as AccountRow[]);
}
