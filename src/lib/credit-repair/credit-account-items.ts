/**
 * Adapts `public.credit_accounts` rows into the `CreditReportItem` shape the
 * dispute analyzer consumes.
 *
 * Two things the table does not store, and which are derived here rather than
 * invented:
 *
 * - **`bureau`** lives on the parent `credit_reports` row, not on the account,
 *   so it is passed in from the join. There is no defensible default; an
 *   account whose report is missing is dropped rather than labelled "all".
 * - **`isNegative`** is not a column. It is derived from `payment_status`, and
 *   the derivation is deliberately conservative: only statuses that are
 *   unambiguously adverse count. An unrecognised status is NOT treated as
 *   negative, because inventing a dispute opportunity against a healthy
 *   account is worse than missing one.
 */

import type { CreditReportItem } from "./ai-dispute-analyzer";

export interface CreditAccountRow {
  id: string;
  account_type: string | null;
  creditor_name: string;
  account_number: string | null;
  balance: number | string | null;
  credit_limit: number | string | null;
  payment_status: string | null;
  opened_date: string | null;
  payment_history: unknown;
}

/** A `credit_accounts` row selected with `credit_reports!inner(bureau)`. */
export type AccountJoinRow = CreditAccountRow & {
  credit_reports: { bureau: string | null } | { bureau: string | null }[] | null;
};

/**
 * Bureau from the embedded parent row, or null.
 *
 * Supabase returns an embedded one-to-one as an object on some queries and as a
 * one-element array on others, so both are handled. An unrecognised or absent
 * bureau yields null and the caller drops the account — see the note above on
 * why there is no defensible default.
 */
export function bureauOf(row: AccountJoinRow): CreditReportItem["bureau"] | null {
  const embedded = Array.isArray(row.credit_reports)
    ? row.credit_reports[0]
    : row.credit_reports;
  const value = (embedded?.bureau ?? "").trim().toLowerCase();
  return value === "experian" || value === "equifax" || value === "transunion"
    ? value
    : null;
}

/** Statuses that represent real adverse reporting, not merely "not current". */
const ADVERSE_STATUSES = new Set([
  "charged_off",
  "charge_off",
  "collection",
  "collections",
  "late_30",
  "late_60",
  "late_90",
  "late_120",
  "default",
  "repossession",
  "foreclosure",
  "settled",
]);

export function isAdverseStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  return ADVERSE_STATUSES.has(status.trim().toLowerCase());
}

/**
 * The analyzer's `status` union is narrower than what the column holds, so the
 * mapping is explicit. Anything unrecognised becomes "open", the neutral value.
 */
function toItemStatus(status: string | null): CreditReportItem["status"] {
  switch ((status ?? "").trim().toLowerCase()) {
    case "charged_off":
    case "charge_off":
      return "charged_off";
    case "collection":
    case "collections":
      return "collection";
    case "paid":
    case "paid_in_full":
      return "paid";
    case "closed":
      return "closed";
    default:
      return "open";
  }
}

function toItemType(
  accountType: string | null,
  status: string | null,
): CreditReportItem["type"] {
  const t = (accountType ?? "").trim().toLowerCase();
  if (t === "collection" || t === "collections") return "collection";
  if (t === "inquiry") return "inquiry";
  if (t === "public_record" || t === "judgment" || t === "lien") {
    return "public_record";
  }
  // A card reported *in* collection is a collection for dispute purposes, which
  // is what decides which FCRA reasons the analyzer offers.
  if (toItemStatus(status) === "collection") return "collection";
  return "account";
}

/**
 * `payment_history` is jsonb and has been seen as an array of period codes and
 * as a preformatted string. The analyzer does substring checks for "30"/"60"/
 * "90", so both collapse to one string.
 */
function toPaymentHistory(raw: unknown): string | undefined {
  if (typeof raw === "string") return raw || undefined;
  if (Array.isArray(raw)) {
    const joined = raw.map((v) => String(v)).join("");
    return joined || undefined;
  }
  return undefined;
}

function toNumber(value: number | string | null): number | undefined {
  if (value === null || value === undefined) return undefined;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function toCreditReportItem(
  row: CreditAccountRow,
  bureau: CreditReportItem["bureau"],
): CreditReportItem {
  return {
    id: row.id,
    type: toItemType(row.account_type, row.payment_status),
    creditorName: row.creditor_name,
    accountNumber: row.account_number ?? undefined,
    status: toItemStatus(row.payment_status),
    balance: toNumber(row.balance),
    creditLimit: toNumber(row.credit_limit),
    paymentHistory: toPaymentHistory(row.payment_history),
    dateOpened: row.opened_date ? new Date(row.opened_date) : undefined,
    bureau,
    isNegative: isAdverseStatus(row.payment_status),
  };
}

/** Human label for an item, used in UI copy. Never a fabricated creditor. */
export function describeItem(item: CreditReportItem): string {
  const parts = [item.creditorName];
  if (item.status === "collection") parts.push("collection account");
  else if (item.status === "charged_off") parts.push("charge-off");
  else if (item.paymentHistory?.includes("90")) parts.push("90-day late payment");
  else if (item.paymentHistory?.includes("60")) parts.push("60-day late payment");
  else if (item.paymentHistory?.includes("30")) parts.push("30-day late payment");
  else parts.push(item.type === "inquiry" ? "credit inquiry" : "account");
  return parts.join(" — ");
}
