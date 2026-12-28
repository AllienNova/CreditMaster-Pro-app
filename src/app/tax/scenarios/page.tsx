"use client";

/**
 * What-ifs: several changes to one set of figures, worked out by the server's
 * tax engine and compared with the figures as entered.
 */

import { useState } from "react";
import type { EnteredFigures } from "@/lib/tax/entered-figures";
import type { ScenarioInput, ScenarioResult } from "@/lib/tax/scenario";
import { formatMoney, formatRate, parseAmount } from "../_components/format";
import {
  CARD,
  HEADING,
  INPUT,
  LABEL,
  MUTED,
  SECONDARY_BUTTON,
} from "../_components/styles";
import {
  AmountField,
  describeFigures,
  TaxFiguresForm,
} from "../_components/TaxFiguresForm";
import { EstimateLimits, RequestError } from "../_components/TaxMessages";
import { useTaxRequest } from "../_components/useTaxRequest";

const CHANGES = [
  { field: "additional401k", label: "Extra into a traditional 401(k)" },
  { field: "additionalIra", label: "Extra into a traditional IRA" },
  { field: "additionalHsa", label: "Extra into an HSA" },
  { field: "additionalCharitable", label: "Gifts to charity" },
  { field: "capitalGainsRealized", label: "Long-term gains from selling" },
  { field: "rothConversion", label: "Moved from a traditional to a Roth IRA" },
] as const satisfies readonly { field: keyof ScenarioInput; label: string }[];

type ChangeField = (typeof CHANGES)[number]["field"];

interface DraftScenario {
  id: number;
  name: string;
  amounts: Partial<Record<ChangeField, string>>;
}

interface Comparison {
  results: ScenarioResult[];
  taxYear: number;
  stateTaxTableYear: number;
}

const BASELINE_NAME = "As entered";
const MAX_SCENARIOS = 5;

/** The request body for one draft, or a message about what to fix. */
function toScenario(draft: DraftScenario): ScenarioInput | string {
  const name = draft.name.trim();
  if (!name) return "Give every what-if a name";
  const scenario: ScenarioInput = { name };
  for (const { field, label } of CHANGES) {
    const amount = parseAmount(draft.amounts[field] ?? "") ?? 0;
    if (!Number.isFinite(amount) || amount < 0) {
      return `${name}: "${label}" must be a number, 0 or more`;
    }
    scenario[field] = amount;
  }
  return scenario;
}

export default function TaxScenariosPage() {
  const [drafts, setDrafts] = useState<DraftScenario[]>([
    { id: 1, name: "What-if 1", amounts: {} },
  ]);
  const [figures, setFigures] = useState<EnteredFigures | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const { data, error, isLoading, post } = useTaxRequest<{
    data: Comparison;
  }>();

  const compare = (entered: EnteredFigures) => {
    const scenarios = drafts.map(toScenario);
    const problem = scenarios.find((item) => typeof item === "string");
    setDraftError(typeof problem === "string" ? problem : null);
    if (problem) return;
    setFigures(entered);
    void post("/api/tax/scenarios/compare", {
      base: entered,
      scenarios: [{ name: BASELINE_NAME }, ...scenarios],
    });
  };

  const update = (id: number, change: Partial<DraftScenario>) =>
    setDrafts((current) =>
      current.map((draft) =>
        draft.id === id ? { ...draft, ...change } : draft,
      ),
    );

  const addDraft = () =>
    setDrafts((current) => {
      const id = Math.max(0, ...current.map((draft) => draft.id)) + 1;
      return [...current, { id, name: `What-if ${id}`, amounts: {} }];
    });

  const problem = draftError ?? error;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Tax what-ifs
          </h1>
          <p className={`mt-1 ${MUTED}`}>
            Enter your figures, describe a change, and compare the tax.
          </p>
        </div>

        <TaxFiguresForm
          title="Your figures"
          submitLabel="Compare"
          isLoading={isLoading}
          onSubmit={compare}
        >
          <div className="mt-8 space-y-6 border-t border-gray-200 pt-6 dark:border-slate-700">
            {drafts.map((draft) => (
              <ScenarioFields
                key={draft.id}
                draft={draft}
                onChange={(change) => update(draft.id, change)}
                onRemove={
                  drafts.length > 1
                    ? () =>
                        setDrafts((current) =>
                          current.filter(({ id }) => id !== draft.id),
                        )
                    : undefined
                }
              />
            ))}
            {drafts.length < MAX_SCENARIOS && (
              <button
                type="button"
                onClick={addDraft}
                className={SECONDARY_BUTTON}
              >
                Add another what-if
              </button>
            )}
          </div>
        </TaxFiguresForm>

        {problem && <RequestError message={problem} />}
        <div role="status" className="sr-only">
          {isLoading && "Comparing"}
          {data && "The comparison is ready"}
        </div>
        {data && figures && (
          <>
            <ComparisonTable comparison={data.data} figures={figures} />
            <EstimateLimits
              taxYear={data.data.taxYear}
              stateTaxTableYear={data.data.stateTaxTableYear}
            />
          </>
        )}
      </div>
    </div>
  );
}

function ScenarioFields({
  draft,
  onChange,
  onRemove,
}: {
  draft: DraftScenario;
  onChange: (change: Partial<DraftScenario>) => void;
  onRemove?: () => void;
}) {
  const nameId = `scenario-${draft.id}-name`;
  return (
    <fieldset>
      <legend className="font-semibold text-gray-900 dark:text-white">
        {draft.name || "What-if"}
      </legend>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-3 lg:max-w-sm">
          <label htmlFor={nameId} className={LABEL}>
            Name
          </label>
          <input
            id={nameId}
            type="text"
            maxLength={60}
            value={draft.name}
            onChange={(event) => onChange({ name: event.target.value })}
            className={INPUT}
          />
        </div>
        {CHANGES.map(({ field, label }) => (
          <AmountField
            key={field}
            label={label}
            value={draft.amounts[field] ?? ""}
            onChange={(value) =>
              onChange({ amounts: { ...draft.amounts, [field]: value } })
            }
          />
        ))}
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${draft.name || "this what-if"}`}
          className={`mt-3 ${SECONDARY_BUTTON}`}
        >
          Remove
        </button>
      )}
    </fieldset>
  );
}

/** "$2,200 less", "$1,500 more" or "No change". */
function describeDifference(difference: number): string {
  const rounded = Math.round(difference);
  if (rounded === 0) return "No change";
  return `${formatMoney(Math.abs(rounded))} ${rounded < 0 ? "less" : "more"}`;
}

function ComparisonTable({
  comparison,
  figures,
}: {
  comparison: Comparison;
  figures: EnteredFigures;
}) {
  const { results, taxYear, stateTaxTableYear } = comparison;
  const [baseline] = results;
  const columns = [
    "Total tax",
    "Compared with as entered",
    "Federal income tax",
    `State income tax (${stateTaxTableYear} rates)`,
    "Share of income",
    "Income after tax",
  ];
  const cell = "px-3 py-3 text-right text-gray-900 dark:text-white";
  return (
    <section aria-labelledby="comparison" className={CARD}>
      <h2 id="comparison" className={HEADING}>
        {taxYear} comparison
      </h2>
      <p className={`mt-1 ${MUTED}`}>
        Based on the figures you entered: {describeFigures(figures)}. Total tax
        includes Social Security and Medicare.
      </p>
      <div
        role="region"
        aria-label="Comparison table"
        tabIndex={0}
        className="mt-4 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
      >
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-slate-700">
              <th
                scope="col"
                className="px-3 py-2 text-left font-medium text-gray-600 dark:text-slate-300"
              >
                What-if
              </th>
              {columns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="px-3 py-2 text-right font-medium text-gray-600 dark:text-slate-300"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {results.map((result, index) => (
              <tr
                key={index}
                className="border-b border-gray-100 last:border-0 dark:border-slate-700"
              >
                <th
                  scope="row"
                  className="px-3 py-3 text-left font-medium text-gray-900 dark:text-white"
                >
                  {result.name}
                </th>
                <td className={`${cell} font-semibold`}>
                  {formatMoney(result.totalTax)}
                </td>
                <td className={cell}>
                  {index === 0
                    ? "Starting point"
                    : describeDifference(result.totalTax - baseline.totalTax)}
                </td>
                <td className={cell}>{formatMoney(result.federalTax)}</td>
                <td className={cell}>{formatMoney(result.stateTax)}</td>
                <td className={cell}>{formatRate(result.effectiveRate)}</td>
                <td className={cell}>{formatMoney(result.takeHomePay)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`mt-3 ${MUTED}`}>
        Lower tax is not always better. Contributions and gifts use money you
        would otherwise keep, and a move to a Roth IRA costs tax now for
        tax-free withdrawals later.
      </p>
    </section>
  );
}
