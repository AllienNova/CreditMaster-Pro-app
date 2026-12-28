/**
 * The credit reports stored on the reader's account.
 *
 * Opening this page never contacts a bureau. It used to call
 * GET /api/credit-bureau/report, which asks all three for a new report on
 * every visit. A pull needs the reader's written instruction for that pull
 * (FCRA 604(a)(2)), and that screen is not built.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import CreditReportViewer from "@/components/credit-bureau/CreditReportViewer";
import CreditScoreCard from "@/components/credit-bureau/CreditScoreCard";
import { BUREAU_NAMES, reportDate } from "@/components/credit-bureau/report-words";
import {
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  PageHeader,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";
import { latestPerBureau, parseReports, type StoredReport } from "@/lib/credit-bureau/parse-reports";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; reports: StoredReport[] };

async function fetchReports(): Promise<StoredReport[]> {
  const response = await fetch("/api/credit-repair/reports");
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return parseReports(await response.json());
}

function NoReports() {
  return (
    <EmptyPanel
      title="No credit reports on your account"
      actions={[
        { href: "/disputes/new", label: "Start a dispute" },
        { href: "/credit-builder", label: "Go to Credit Builder" },
      ]}
    >
      You cannot add a report here yet. You can get free reports from all three bureaus at{" "}
      <a
        href="https://www.annualcreditreport.com"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-emerald-700 underline"
      >
        AnnualCreditReport.com
      </a>{" "}
      and use what they say to write a dispute.
    </EmptyPanel>
  );
}

function Reports({ reports }: { reports: StoredReport[] }) {
  const [selectedId, setSelectedId] = useState(reports[0].id);
  const selected = reports.find((report) => report.id === selectedId) ?? reports[0];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {latestPerBureau(reports).map((report) => (
          <CreditScoreCard key={report.id} report={report} />
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        {reports.length > 1 && (
          <label className="block text-sm font-medium text-gray-700 dark:text-slate-200">
            Report to view
            <select
              value={selected.id}
              onChange={(event) => setSelectedId(event.target.value)}
              className="mt-1 block min-h-11 rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
            >
              {reports.map((report) => (
                <option key={report.id} value={report.id}>
                  {BUREAU_NAMES[report.bureau]}, {reportDate(report.reportDate)}
                </option>
              ))}
            </select>
          </label>
        )}
        <Link href="/disputes/new" className={SECONDARY_BUTTON_CLASS}>
          Dispute an item
        </Link>
      </div>
      <CreditReportViewer key={selected.id} report={selected} />
    </div>
  );
}

export default function CreditReportsPage() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      setState({ status: "ready", reports: await fetchReports() });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Credit reports">The reports stored on your account.</PageHeader>
      {state.status === "loading" && <LoadingPanel label="Loading your credit reports..." />}
      {state.status === "error" && (
        <ErrorPanel message="We could not load your credit reports." onRetry={() => void load()} />
      )}
      {state.status === "ready" &&
        (state.reports.length > 0 ? <Reports reports={state.reports} /> : <NoReports />)}
    </div>
  );
}
