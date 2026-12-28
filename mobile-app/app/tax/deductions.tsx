/**
 * The deductions the reader has recorded, and whether itemizing beats the
 * standard deduction. Categories, limits and the comparison come from the
 * server.
 *
 * Reads the API directly instead of the tax store, whose summary fetch drops
 * errors: the comparison would then be missing with no reason given.
 */

import React, { useCallback, useEffect, useState } from "react";
import { Alert, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../../src/components/Button";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { api } from "../../src/services/api/client";
import {
  taxDeductionsApi,
  type DeductionCategory,
  type TaxDeduction,
} from "../../src/services/api/tax";
import {
  AmountField,
  Choice,
  ErrorCard,
  FigureRow,
  formatDay,
  formatMoney,
  LOAD_ERROR,
  parseAmount,
  taxStyles,
} from "./index";

const TITLE = "Deductions";
const YEARS_SHOWN = 3;

interface DeductionSummary {
  itemizedVsStandard: {
    itemizedTotal: number;
    standardDeduction: number;
    recommendation: "itemize" | "standard";
    savings: number;
  };
  filingStatusAssumed: boolean;
  notes: string[];
}

type NewDeduction = Pick<TaxDeduction, "category" | "name" | "amount" | "date">;

/** Today on this phone, as YYYY-MM-DD. */
function today(): string {
  const now = new Date();
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export default function DeductionsScreen() {
  const [thisYear] = useState(() => new Date().getFullYear());
  const [year, setYear] = useState(thisYear);
  const [categories, setCategories] = useState<DeductionCategory[] | null>(
    null,
  );
  const [summary, setSummary] = useState<DeductionSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setSummaryError(null);
    const [list, comparison] = await Promise.all([
      taxDeductionsApi.getCategories(year),
      api.get<DeductionSummary>(`/tax/deductions/summary?year=${year}`),
    ]);
    if (list.success && list.data) setCategories(list.data.categories);
    else setError(list.error?.message ?? LOAD_ERROR);
    if (comparison.success && comparison.data) setSummary(comparison.data);
    else {
      setSummary(null);
      setSummaryError(comparison.error?.message ?? LOAD_ERROR);
    }
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeYear = (next: number) => {
    if (next === year) return;
    setCategories(null);
    setSummary(null);
    setYear(next);
  };

  const add = async (deduction: NewDeduction): Promise<string | null> => {
    const response = await taxDeductionsApi.add(deduction);
    if (!response.success) return response.error?.message ?? LOAD_ERROR;
    setShowForm(false);
    // The date decides the tax year, so show the year it was filed under.
    const filedYear = Number(deduction.date.slice(0, 4));
    if (filedYear === year) await load();
    else changeYear(filedYear);
    return null;
  };

  const confirmDelete = (item: TaxDeduction) =>
    Alert.alert("Delete this deduction?", item.name, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const response = await taxDeductionsApi.delete(item.id);
          if (response.success) await load();
          else Alert.alert("Not deleted", `"${item.name}" is still recorded.`);
        },
      },
    ]);

  if (error) {
    return <ScreenError title={TITLE} message={error} onRetry={load} />;
  }
  if (!categories) {
    return <ScreenLoading title={TITLE} message="Loading deductions" />;
  }

  const recorded = categories.filter(({ items }) => items.length > 0);

  return (
    <SafeAreaView style={taxStyles.screen} edges={["top"]}>
      <ScreenHeader title={TITLE} />
      <ScrollView
        contentContainerStyle={taxStyles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={taxStyles.card}>
          <Text style={taxStyles.label}>Tax year</Text>
          {Array.from({ length: YEARS_SHOWN }, (_, i) => thisYear - i).map(
            (option) => (
              <Choice
                key={option}
                role="radio"
                label={String(option)}
                selected={option === year}
                onPress={() => changeYear(option)}
              />
            ),
          )}
        </View>

        {summary && <SummaryCard summary={summary} year={year} />}
        {summaryError && (
          <ErrorCard
            message={`We could not compare with the standard deduction. ${summaryError}`}
            onRetry={load}
          />
        )}

        {showForm ? (
          <DeductionForm
            categories={categories}
            oldestYear={thisYear - YEARS_SHOWN + 1}
            newestYear={thisYear}
            onAdd={add}
            onCancel={() => setShowForm(false)}
          />
        ) : (
          <Button title="Add a deduction" onPress={() => setShowForm(true)} />
        )}

        {recorded.length === 0 && (
          <View style={taxStyles.card}>
            <Text accessibilityRole="header" style={taxStyles.heading}>
              No deductions for {year}
            </Text>
            <Text style={taxStyles.muted}>
              Add gifts, mortgage interest, medical bills or taxes you paid.
            </Text>
          </View>
        )}
        {recorded.map((category) => (
          <CategoryCard
            key={category.id}
            category={category}
            onDelete={confirmDelete}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryCard({
  summary,
  year,
}: {
  summary: DeductionSummary;
  year: number;
}) {
  const { itemizedTotal, standardDeduction, recommendation, savings } =
    summary.itemizedVsStandard;
  const better =
    recommendation === "itemize"
      ? "Your recorded deductions are larger"
      : "The standard deduction is larger";
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        {better}
      </Text>
      <Text style={taxStyles.muted}>
        By {formatMoney(savings)} for {year}. That is the difference in the
        deduction, not tax saved.
      </Text>
      <FigureRow
        label="Recorded deductions that count"
        value={formatMoney(itemizedTotal)}
      />
      <FigureRow
        label={`${year} standard deduction`}
        value={formatMoney(standardDeduction)}
      />
      {summary.filingStatusAssumed && (
        <Text style={taxStyles.muted}>
          We do not have your filing status, so this uses the figures for a
          single person.
        </Text>
      )}
      {summary.notes.map((note) => (
        <Text key={note} style={taxStyles.muted}>
          {note}
        </Text>
      ))}
    </View>
  );
}

function CategoryCard({
  category,
  onDelete,
}: {
  category: DeductionCategory;
  onDelete: (item: TaxDeduction) => void;
}) {
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        {category.name}
      </Text>
      <FigureRow label="Recorded" value={formatMoney(category.currentTotal)} />
      {category.maxDeductible !== undefined && (
        <FigureRow
          label="Most that can count"
          value={formatMoney(category.maxDeductible)}
        />
      )}
      {category.items.map((item) => (
        <View key={item.id} style={taxStyles.item}>
          <FigureRow label={item.name} value={formatMoney(item.amount)} />
          <Text style={taxStyles.muted}>{formatDay(item.date)}</Text>
          <Button
            title="Delete"
            accessibilityLabel={`Delete ${item.name}`}
            variant="outline"
            size="sm"
            onPress={() => onDelete(item)}
          />
        </View>
      ))}
    </View>
  );
}

interface DeductionFormProps {
  categories: DeductionCategory[];
  oldestYear: number;
  newestYear: number;
  /** Resolves to a message when the deduction was not saved. */
  onAdd: (deduction: NewDeduction) => Promise<string | null>;
  onCancel: () => void;
}

function DeductionForm({
  categories,
  oldestYear,
  newestYear,
  onAdd,
  onCancel,
}: DeductionFormProps) {
  const [category, setCategory] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const findProblem = (): string | null => {
    const value = parseAmount(amount);
    const paidYear = Number(date.slice(0, 4));
    if (!category) return "Choose a category";
    if (!name.trim()) return "Enter a description";
    if (!Number.isFinite(value) || value <= 0) {
      return "Enter the amount as a number above 0";
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
      return "Enter the date as YYYY-MM-DD";
    }
    return paidYear < oldestYear || paidYear > newestYear
      ? `The date must be in ${oldestYear} to ${newestYear}`
      : null;
  };

  const save = async () => {
    const problem = findProblem();
    setError(problem);
    if (problem) return;
    setIsSaving(true);
    const failure = await onAdd({
      category,
      name: name.trim(),
      amount: parseAmount(amount),
      date,
    });
    if (failure) {
      setError(`Not saved. ${failure}`);
      setIsSaving(false);
    }
  };

  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        Add a deduction
      </Text>
      <Text style={taxStyles.label}>Category</Text>
      {categories.map((option) => (
        <Choice
          key={option.id}
          role="radio"
          label={option.name}
          selected={category === option.id}
          onPress={() => setCategory(option.id)}
        />
      ))}
      <Text style={taxStyles.label}>Description</Text>
      <TextInput
        accessibilityLabel="Description"
        style={taxStyles.input}
        value={name}
        onChangeText={setName}
      />
      <AmountField label="Amount" value={amount} onChange={setAmount} />
      <Text style={taxStyles.label}>Date paid (YYYY-MM-DD)</Text>
      <TextInput
        accessibilityLabel="Date paid"
        style={taxStyles.input}
        value={date}
        onChangeText={setDate}
      />
      {error && (
        <Text accessibilityRole="alert" style={taxStyles.error}>
          {error}
        </Text>
      )}
      <Button
        title="Save deduction"
        onPress={save}
        loading={isSaving}
        disabled={isSaving}
      />
      <Button title="Cancel" variant="outline" onPress={onCancel} />
    </View>
  );
}
