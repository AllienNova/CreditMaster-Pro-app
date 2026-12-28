/** One bureau's latest recorded score, or a plain "no score" state. */

import type { Bureau } from "@/lib/credit-monitoring/credit-monitoring-service";
import {
  BODY_CLASS,
  PANEL_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

const BUREAU_NAMES: Record<Bureau, string> = {
  experian: "Experian",
  equifax: "Equifax",
  transunion: "TransUnion",
};

const MIN_SCORE = 300;
const MAX_SCORE = 850;

const RATINGS = [
  { from: 800, label: "Excellent" },
  { from: 740, label: "Very good" },
  { from: 670, label: "Good" },
  { from: 580, label: "Fair" },
] as const;

const ratingFor = (score: number): string =>
  RATINGS.find((rating) => score >= rating.from)?.label ?? "Poor";

interface CreditScoreCardProps {
  bureau: Bureau;
  score?: number;
  /** When the score was recorded, if known. */
  recordedOn?: string;
}

export default function CreditScoreCard({
  bureau,
  score,
  recordedOn,
}: CreditScoreCardProps) {
  return (
    <div className={PANEL_CLASS}>
      <h3 className={SUBHEADING_CLASS}>{BUREAU_NAMES[bureau]}</h3>
      {score ? (
        <>
          <p className="mt-2 text-4xl font-bold text-gray-900 dark:text-white">
            {score}
          </p>
          <p className={`mt-1 ${BODY_CLASS}`}>
            {ratingFor(score)}, on a scale of {MIN_SCORE} to {MAX_SCORE}
          </p>
          {recordedOn && (
            <p className={BODY_CLASS}>Recorded {recordedOn}</p>
          )}
        </>
      ) : (
        <p className={`mt-2 ${BODY_CLASS}`}>No score on file</p>
      )}
    </div>
  );
}
