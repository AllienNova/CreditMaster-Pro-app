/**
 * Reads `GET /api/credit-repair/reports` into the list /credit-reports shows.
 *
 * A stored item is spelled the way its writer spelled it: the bureau clients
 * use snake_case (`creditor_name`), the report parser camelCase
 * (`creditorName`). Both are accepted. A value that is missing stays null, so
 * the screen can say so instead of showing 0.
 */

import type { Bureau } from "@/types/credit-bureau";

type JsonObject = Record<string, unknown>;

export interface ReportAccount {
  id: string;
  creditorName: string;
  /** Last four characters only. */
  accountEnding: string | null;
  balance: number | null;
  creditLimit: number | null;
  paymentStatus: string | null;
  openedDate: string | null;
}

export interface ReportInquiry {
  id: string;
  creditorName: string;
  inquiryDate: string | null;
  inquiryType: string | null;
}

export interface ReportPublicRecord {
  id: string;
  recordType: string;
  filingDate: string | null;
  amount: number | null;
}

export interface StoredReport {
  id: string;
  bureau: Bureau;
  reportDate: string;
  score: number | null;
  accounts: ReportAccount[];
  inquiries: ReportInquiry[];
  publicRecords: ReportPublicRecord[];
}

const BUREAUS: readonly string[] = ["experian", "equifax", "transunion"];

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isBureau = (value: unknown): value is Bureau =>
  typeof value === "string" && BUREAUS.includes(value);

const objectsIn = (value: unknown): JsonObject[] =>
  Array.isArray(value) ? value.filter(isObject) : [];

function text(source: JsonObject, ...keys: string[]): string | null {
  const found = keys.map((key) => source[key]).find((v) => typeof v === "string" && v.trim() !== "");
  return typeof found === "string" ? found : null;
}

function amount(source: JsonObject, ...keys: string[]): number | null {
  const found = keys.map((key) => source[key]).find((v) => typeof v === "number" && Number.isFinite(v));
  return typeof found === "number" ? found : null;
}

function toAccount(raw: JsonObject, index: number): ReportAccount {
  return {
    id: text(raw, "id") ?? `account-${index}`,
    creditorName: text(raw, "creditor_name", "creditorName") ?? "Unnamed account",
    accountEnding: text(raw, "account_number", "accountNumber")?.slice(-4) ?? null,
    balance: amount(raw, "balance"),
    creditLimit: amount(raw, "credit_limit", "creditLimit"),
    paymentStatus: text(raw, "payment_status", "paymentStatus"),
    openedDate: text(raw, "opened_date", "openedDate"),
  };
}

function toInquiry(raw: JsonObject, index: number): ReportInquiry {
  return {
    id: text(raw, "id") ?? `inquiry-${index}`,
    creditorName: text(raw, "creditor_name", "creditorName") ?? "Unnamed company",
    inquiryDate: text(raw, "inquiry_date", "inquiryDate"),
    inquiryType: text(raw, "inquiry_type", "inquiryType"),
  };
}

function toPublicRecord(raw: JsonObject, index: number): ReportPublicRecord {
  return {
    id: text(raw, "id") ?? `record-${index}`,
    recordType: text(raw, "record_type", "recordType") ?? "Public record",
    filingDate: text(raw, "filing_date", "filingDate"),
    amount: amount(raw, "amount"),
  };
}

function toReport(raw: JsonObject): StoredReport[] {
  const id = text(raw, "id");
  const reportDate = text(raw, "reportDate", "report_date");
  if (!id || !reportDate || !isBureau(raw.bureau)) return [];
  return [
    {
      id,
      bureau: raw.bureau,
      reportDate,
      score: amount(raw, "score", "credit_score"),
      accounts: objectsIn(raw.accounts).map(toAccount),
      inquiries: objectsIn(raw.inquiries).map(toInquiry),
      publicRecords: objectsIn(raw.publicRecords ?? raw.public_records).map(toPublicRecord),
    },
  ];
}

/** Throws on a response that is not a report list: that is a failure, not "none". */
export function parseReports(json: unknown): StoredReport[] {
  const data = isObject(json) ? json.data : undefined;
  if (!isObject(data) || !Array.isArray(data.reports)) {
    throw new Error("Unexpected credit reports response");
  }
  return objectsIn(data.reports).flatMap(toReport);
}

/** The newest report from each bureau. The API sends newest first. */
export function latestPerBureau(reports: readonly StoredReport[]): StoredReport[] {
  return reports.filter((report, index) => reports.findIndex((r) => r.bureau === report.bureau) === index);
}
