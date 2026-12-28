"use client";

import { useState, type ReactNode } from "react";
import { BODY_CLASS, HEADING_CLASS, PANEL_CLASS, SUBHEADING_CLASS } from "@/components/credit/ScreenParts";
import type {
  ReportAccount,
  ReportInquiry,
  ReportPublicRecord,
  StoredReport,
} from "@/lib/credit-bureau/parse-reports";
import { BUREAU_NAMES, reportAmount, reportDate, sentence } from "./report-words";

type Section = "accounts" | "inquiries" | "publicRecords";

const SECTIONS: ReadonlyArray<{ id: Section; label: string; none: string }> = [
  { id: "accounts", label: "Accounts", none: "This report lists no accounts." },
  { id: "inquiries", label: "Inquiries", none: "This report lists no inquiries." },
  { id: "publicRecords", label: "Public records", none: "This report lists no public records." },
];

const FIELD_CLASS =
  "min-h-11 rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white";

const matches = (name: string, query: string): boolean =>
  name.toLowerCase().includes(query.trim().toLowerCase());

function Item({ title, facts }: { title: string; facts: ReadonlyArray<[string, ReactNode]> }) {
  return (
    <li className="rounded-lg border border-gray-200 p-4 dark:border-slate-700">
      <h3 className={`break-words ${SUBHEADING_CLASS}`}>{title}</h3>
      <dl className="mt-3 grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-gray-600 dark:text-slate-300">{label}</dt>
            <dd className="break-words font-medium text-gray-900 dark:text-white">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

const accountItem = (account: ReportAccount) => (
  <Item
    key={account.id}
    title={account.accountEnding ? `${account.creditorName}, ending ${account.accountEnding}` : account.creditorName}
    facts={[
      ["Status", account.paymentStatus ? sentence(account.paymentStatus) : "Not reported"],
      ["Balance", reportAmount(account.balance)],
      ["Credit limit", reportAmount(account.creditLimit)],
      ["Opened", reportDate(account.openedDate)],
    ]}
  />
);

const inquiryItem = (inquiry: ReportInquiry) => (
  <Item
    key={inquiry.id}
    title={inquiry.creditorName}
    facts={[
      ["Type", inquiry.inquiryType ? sentence(inquiry.inquiryType) : "Not reported"],
      ["Date", reportDate(inquiry.inquiryDate)],
    ]}
  />
);

const recordItem = (record: ReportPublicRecord) => (
  <Item
    key={record.id}
    title={sentence(record.recordType)}
    facts={[
      ["Filed", reportDate(record.filingDate)],
      ["Amount", reportAmount(record.amount)],
    ]}
  />
);

export default function CreditReportViewer({ report }: { report: StoredReport }) {
  const [section, setSection] = useState<Section>("accounts");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");

  // Only the statuses this report uses: a fixed list missed half the spellings.
  const statuses = [...new Set(report.accounts.flatMap((a) => (a.paymentStatus ? [a.paymentStatus] : [])))];
  const rows: Record<Section, ReactNode[]> = {
    accounts: report.accounts
      .filter((a) => matches(a.creditorName, query) && (status === "all" || a.paymentStatus === status))
      .map(accountItem),
    inquiries: report.inquiries.filter((i) => matches(i.creditorName, query)).map(inquiryItem),
    publicRecords: report.publicRecords.filter((r) => matches(sentence(r.recordType), query)).map(recordItem),
  };
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>
        {BUREAU_NAMES[report.bureau]} report, {reportDate(report.reportDate)}
      </h2>

      <div role="group" aria-label="Report section" className="mt-4 flex flex-wrap gap-2">
        {SECTIONS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={section === id}
            onClick={() => setSection(id)}
            className={`min-h-11 rounded-lg border px-4 py-2 text-sm font-medium ${
              section === id
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            {label} ({report[id].length})
          </button>
        ))}
      </div>

      {report[section].length > 0 && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="search"
            aria-label="Search this report"
            placeholder="Search by name"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={`w-full min-w-0 sm:flex-1 ${FIELD_CLASS}`}
          />
          {section === "accounts" && statuses.length > 1 && (
            <select
              aria-label="Filter by account status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={FIELD_CLASS}
            >
              <option value="all">All statuses</option>
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {sentence(value)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {rows[section].length > 0 ? (
        <ul className="mt-4 space-y-3">{rows[section]}</ul>
      ) : (
        <p role="status" className={`mt-6 ${BODY_CLASS}`}>
          {report[section].length === 0 ? current.none : "Nothing matches your search."}
        </p>
      )}
    </section>
  );
}
