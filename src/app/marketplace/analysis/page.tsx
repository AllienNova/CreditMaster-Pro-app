/**
 * Report analysis. POST /api/credit-report/analyze answers 501 because there
 * is no report parser, so this page does not ask anyone for their report.
 */
import Link from "next/link";
import {
  CARD,
  HEADING,
  MUTED,
  PageHeading,
  PRIMARY,
} from "@/components/marketplace/ui";

export const metadata = {
  title: "Report analysis | Fynvita",
  description: "Report analysis is not available yet. What you can do today.",
};

export default function AnalysisPage() {
  return (
    <div className="space-y-8">
      <PageHeading title="Report analysis">
        Fynvita cannot read a credit report yet, so please do not send one.
      </PageHeading>
      <section aria-labelledby="analysis-now" className={CARD}>
        <h2 id="analysis-now" className={HEADING}>
          What you can do now
        </h2>
        <ol className={`mt-3 list-decimal space-y-2 pl-5 ${MUTED}`}>
          <li>
            Get your free reports at{" "}
            <a
              href="https://www.annualcreditreport.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-700 underline"
            >
              AnnualCreditReport.com
            </a>
            .
          </li>
          <li>
            Look for accounts you do not recognise, wrong balances and payments
            marked late that were on time.
          </li>
          <li>Draft a letter here for anything that is wrong.</li>
        </ol>
        <Link href="/disputes/new" className={`mt-5 ${PRIMARY}`}>
          Draft a dispute letter
        </Link>
      </section>
    </div>
  );
}
