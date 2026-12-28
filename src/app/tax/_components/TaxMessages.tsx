import { CARD, HEADING, MUTED, SECONDARY_BUTTON } from "./styles";

interface RequestErrorProps {
  message: string;
  onRetry?: () => void;
}

export function RequestError({ message, onRetry }: RequestErrorProps) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
    >
      <p>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={`mt-3 ${SECONDARY_BUTTON}`}
        >
          Try again
        </button>
      )}
    </div>
  );
}

/** What the estimate assumes, so nobody files from it. */
export function EstimateLimits({
  taxYear,
  stateTaxTableYear,
}: {
  taxYear: number;
  stateTaxTableYear: number;
}) {
  return (
    <section aria-labelledby="estimate-limits" className={CARD}>
      <h2 id="estimate-limits" className={HEADING}>
        What this estimate leaves out
      </h2>
      <ul className={`mt-3 list-disc space-y-2 pl-5 ${MUTED}`}>
        <li>
          Federal tax uses {taxYear} figures from the IRS. State tax uses{" "}
          {stateTaxTableYear} rates, so it may differ from what you owe.
        </li>
        <li>
          All your income is treated as wages, and you take the standard
          deduction unless your entered deductions are larger.
        </li>
        <li>
          Tax credits, local income tax, and the newer deductions for tips,
          overtime and people 65 or older are not included.
        </li>
        <li>
          If you enter a 401(k) contribution, we count you as having a plan at
          work. A plan at work can reduce or end the deduction for a traditional
          IRA. If you or your spouse has one and you entered nothing, your tax
          may be higher than shown.
        </li>
        <li>This is not tax advice. Check with a tax professional.</li>
      </ul>
    </section>
  );
}
