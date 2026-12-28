import { BODY_CLASS, PANEL_CLASS, SUBHEADING_CLASS } from "@/components/credit/ScreenParts";
import type { StoredReport } from "@/lib/credit-bureau/parse-reports";
import { BUREAU_NAMES, reportDate } from "./report-words";

const RATINGS = [
  { from: 800, label: "Excellent" },
  { from: 740, label: "Very good" },
  { from: 670, label: "Good" },
  { from: 580, label: "Fair" },
  { from: 0, label: "Poor" },
] as const;

const ratingFor = (score: number): string =>
  RATINGS.find((rating) => score >= rating.from)?.label ?? "Poor";

/** The score one bureau put on its latest report. */
export default function CreditScoreCard({ report }: { report: StoredReport }) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={SUBHEADING_CLASS}>{BUREAU_NAMES[report.bureau]}</h2>
      {report.score === null ? (
        <p className={`mt-3 ${BODY_CLASS}`}>This report came without a score.</p>
      ) : (
        <p className="mt-3 flex items-baseline gap-2">
          <span className="text-4xl font-bold tabular-nums text-gray-900 dark:text-white">
            {report.score}
          </span>
          <span className={BODY_CLASS}>{ratingFor(report.score)}, out of 850</span>
        </p>
      )}
      <p className={`mt-3 ${BODY_CLASS}`}>Report dated {reportDate(report.reportDate)}</p>
    </section>
  );
}
