/**
 * What-ifs: changes to one set of figures, worked out by the server and
 * compared with the figures as entered.
 */

import React, { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../../src/components/Button";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { api } from "../../src/services/api/client";
import type {
  TaxScenarioInput,
  TaxScenarioResult,
} from "../../src/services/api/tax";
import {
  AmountField,
  describeFigures,
  ErrorCard,
  EstimateLimits,
  FigureRow,
  formatMoney,
  formatRate,
  LOAD_ERROR,
  parseAmount,
  TaxFiguresForm,
  taxStyles,
  type TaxFigures,
} from "./index";

const CHANGES = [
  { field: "additional401k", label: "Extra into a traditional 401(k)" },
  { field: "additionalIra", label: "Extra into a traditional IRA" },
  { field: "additionalHsa", label: "Extra into an HSA" },
  { field: "additionalCharitable", label: "Gifts to charity" },
  { field: "capitalGainsRealized", label: "Long-term gains from selling" },
  { field: "rothConversion", label: "Moved from a traditional to a Roth IRA" },
] as const;

type ChangeField = (typeof CHANGES)[number]["field"];

/** Income comes from the base figures, so a what-if does not repeat it. */
type ScenarioRequest = Pick<TaxScenarioInput, "name"> &
  Partial<Record<ChangeField, number>>;

interface DraftScenario {
  id: number;
  name: string;
  amounts: Partial<Record<ChangeField, string>>;
}

interface Comparison {
  results: TaxScenarioResult[];
  taxYear: number;
  stateTaxTableYear: number;
}

const BASELINE_NAME = "As entered";
const MAX_SCENARIOS = 5;

/** The request body for one draft, or a message about what to fix. */
function toScenario(draft: DraftScenario): ScenarioRequest | string {
  const name = draft.name.trim();
  if (!name) return "Give every what-if a name";
  const scenario: ScenarioRequest = { name };
  for (const { field, label } of CHANGES) {
    const amount = parseAmount(draft.amounts[field] ?? "");
    if (!Number.isFinite(amount) || amount < 0) {
      return `${name}: "${label}" must be a number, 0 or more`;
    }
    scenario[field] = amount;
  }
  return scenario;
}

export default function TaxScenariosScreen() {
  const [drafts, setDrafts] = useState<DraftScenario[]>([
    { id: 1, name: "What-if 1", amounts: {} },
  ]);
  const [figures, setFigures] = useState<TaxFigures | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const compare = async (base: TaxFigures) => {
    const scenarios = drafts.map(toScenario);
    const problem = scenarios.find((item) => typeof item === "string");
    setComparison(null);
    setError(typeof problem === "string" ? problem : null);
    if (problem) return;

    setFigures(base);
    setIsLoading(true);
    const response = await api.post<Comparison>("/tax/scenarios/compare", {
      base,
      scenarios: [{ name: BASELINE_NAME }, ...scenarios],
    });
    setIsLoading(false);
    if (response.success && response.data) setComparison(response.data);
    else setError(response.error?.message ?? LOAD_ERROR);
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

  return (
    <SafeAreaView style={taxStyles.screen} edges={["top"]}>
      <ScreenHeader title="Tax what-ifs" />
      <ScrollView
        contentContainerStyle={taxStyles.content}
        keyboardShouldPersistTaps="handled"
      >
        <TaxFiguresForm
          submitLabel="Compare"
          isLoading={isLoading}
          onSubmit={compare}
        >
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
            <Button
              title="Add another what-if"
              variant="outline"
              onPress={addDraft}
            />
          )}
        </TaxFiguresForm>
        {error && <ErrorCard message={error} />}
        {comparison && figures && (
          <>
            <Results comparison={comparison} figures={figures} />
            <EstimateLimits
              taxYear={comparison.taxYear}
              stateTaxTableYear={comparison.stateTaxTableYear}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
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
  return (
    <View style={taxStyles.item}>
      <Text accessibilityRole="header" style={taxStyles.itemTitle}>
        {draft.name || "What-if"}
      </Text>
      <Text style={taxStyles.label}>Name</Text>
      <TextInput
        accessibilityLabel={`Name of what-if ${draft.id}`}
        style={taxStyles.input}
        value={draft.name}
        maxLength={60}
        onChangeText={(name) => onChange({ name })}
      />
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
      {onRemove && (
        <Button
          title="Remove"
          accessibilityLabel={`Remove ${draft.name || "this what-if"}`}
          variant="outline"
          onPress={onRemove}
        />
      )}
    </View>
  );
}

function describeDifference(difference: number): string {
  const rounded = Math.round(difference);
  if (rounded === 0) return "No change";
  return `${formatMoney(Math.abs(rounded))} ${rounded < 0 ? "less" : "more"}`;
}

function Results({
  comparison,
  figures,
}: {
  comparison: Comparison;
  figures: TaxFigures;
}) {
  const { results, taxYear, stateTaxTableYear } = comparison;
  const [baseline] = results;
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        {taxYear} comparison
      </Text>
      <Text style={taxStyles.muted}>
        Based on the figures you entered: {describeFigures(figures)}. Total tax
        includes Social Security and Medicare.
      </Text>
      {results.map((result, index) => (
        <View key={index} style={taxStyles.item}>
          <Text style={taxStyles.itemTitle}>{result.name}</Text>
          <FigureRow label="Total tax" value={formatMoney(result.totalTax)} />
          {index > 0 && (
            <FigureRow
              label="Compared with as entered"
              value={describeDifference(result.totalTax - baseline.totalTax)}
            />
          )}
          <FigureRow
            label="Federal income tax"
            value={formatMoney(result.federalTax)}
          />
          <FigureRow
            label={`State income tax (${stateTaxTableYear} rates)`}
            value={formatMoney(result.stateTax)}
          />
          <FigureRow
            label="Share of income"
            value={formatRate(result.effectiveRate)}
          />
          <FigureRow
            label="Income after tax"
            value={formatMoney(result.takeHomePay)}
          />
        </View>
      ))}
      <Text style={taxStyles.muted}>
        Lower tax is not always better. Contributions and gifts use money you
        would otherwise keep, and a move to a Roth IRA costs tax now for
        tax-free withdrawals later.
      </Text>
    </View>
  );
}
