"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import {
  parseEnteredFigures,
  type EnteredFigures,
} from "@/lib/tax/entered-figures";
import { STATE_TAX_INFO } from "@/lib/tax/types/tax-jurisdiction.types";
import { FilingStatus } from "@/lib/tax/types/tax-profile.types";
import { formatMoney, parseAmount } from "./format";
import { CARD, HEADING, INPUT, LABEL, MUTED, PRIMARY_BUTTON } from "./styles";

export const FILING_STATUS_LABELS: Record<FilingStatus, string> = {
  [FilingStatus.SINGLE]: "Single",
  [FilingStatus.MARRIED_FILING_JOINTLY]: "Married, filing together",
  [FilingStatus.MARRIED_FILING_SEPARATELY]: "Married, filing separately",
  [FilingStatus.HEAD_OF_HOUSEHOLD]: "Head of household",
  [FilingStatus.QUALIFYING_SURVIVING_SPOUSE]: "Qualifying surviving spouse",
};

const STATES = Object.entries(STATE_TAX_INFO)
  .map(([code, { stateName }]) => ({ code, stateName }))
  .sort((a, b) => a.stateName.localeCompare(b.stateName));

/** "$95,000 income, single, California", shown beside every result. */
export function describeFigures(figures: EnteredFigures): string {
  const state = STATE_TAX_INFO[figures.stateOfResidence].stateName;
  const status = FILING_STATUS_LABELS[figures.filingStatus].toLowerCase();
  return `${formatMoney(figures.grossIncome)} income, ${status}, ${state}`;
}

interface AmountFieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}

export function AmountField({
  label,
  hint,
  value,
  onChange,
  required = false,
}: AmountFieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={INPUT}
      />
      {hint && (
        <p id={`${id}-hint`} className={`mt-1 ${MUTED}`}>
          {hint}
        </p>
      )}
    </div>
  );
}

interface TaxFiguresFormProps {
  title: string;
  submitLabel: string;
  isLoading: boolean;
  onSubmit: (figures: EnteredFigures) => void;
  /** Extra fields that belong to the same submit button. */
  children?: ReactNode;
}

/**
 * Income, filing status, state and contributions so far. Starts empty: nothing
 * is stored to fill it from, and a sample figure would look like the reader's.
 */
export function TaxFiguresForm({
  title,
  submitLabel,
  isLoading,
  onSubmit,
  children,
}: TaxFiguresFormProps) {
  const id = useId();
  const [income, setIncome] = useState("");
  const [filingStatus, setFilingStatus] = useState("");
  const [state, setState] = useState("");
  const [paid401k, setPaid401k] = useState("");
  const [paidIra, setPaidIra] = useState("");
  const [paidHsa, setPaidHsa] = useState("");
  const [hasHdhp, setHasHdhp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseEnteredFigures({
      grossIncome: parseAmount(income) ?? undefined,
      filingStatus: filingStatus || undefined,
      stateOfResidence: state || undefined,
      ytd401kContribution: parseAmount(paid401k) ?? 0,
      ytdIraContribution: parseAmount(paidIra) ?? 0,
      ytdHsaContribution: parseAmount(paidHsa) ?? 0,
      hasHdhp,
    });
    setError(parsed.ok ? null : parsed.error);
    if (parsed.ok) onSubmit(parsed.figures);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className={CARD}>
      <h2 className={HEADING}>{title}</h2>
      <p className={`mt-1 ${MUTED}`}>
        We use these figures for this estimate only. They are not saved.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <AmountField
          label="Income before tax this year"
          hint="Treated as wages from a job"
          value={income}
          onChange={setIncome}
          required
        />
        <div>
          <label htmlFor={`${id}-status`} className={LABEL}>
            Filing status
          </label>
          <select
            id={`${id}-status`}
            required
            value={filingStatus}
            onChange={(event) => setFilingStatus(event.target.value)}
            className={INPUT}
          >
            <option value="">Choose one</option>
            {Object.entries(FILING_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-state`} className={LABEL}>
            State you live in
          </label>
          <select
            id={`${id}-state`}
            required
            value={state}
            onChange={(event) => setState(event.target.value)}
            className={INPUT}
          >
            <option value="">Choose one</option>
            {STATES.map(({ code, stateName }) => (
              <option key={code} value={code}>
                {stateName}
              </option>
            ))}
          </select>
        </div>
        <AmountField
          label="Paid into a traditional 401(k) this year"
          hint="Leave blank if none"
          value={paid401k}
          onChange={setPaid401k}
        />
        <AmountField
          label="Paid into a traditional IRA this year"
          hint="Leave blank if none"
          value={paidIra}
          onChange={setPaidIra}
        />
        <AmountField
          label="Paid into an HSA this year"
          hint="Leave blank if none"
          value={paidHsa}
          onChange={setPaidHsa}
        />
      </div>
      <div className="mt-4 flex items-start gap-2">
        <input
          id={`${id}-hdhp`}
          type="checkbox"
          checked={hasHdhp}
          onChange={(event) => setHasHdhp(event.target.checked)}
          className="mt-1 h-4 w-4 accent-emerald-700"
        />
        <label
          htmlFor={`${id}-hdhp`}
          className="text-sm text-gray-700 dark:text-slate-200"
        >
          I have a high-deductible health plan, so I can use an HSA
        </label>
      </div>
      {children}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={isLoading}
        className={`mt-6 ${PRIMARY_BUTTON}`}
      >
        {isLoading ? "Working it out..." : submitLabel}
      </button>
    </form>
  );
}
