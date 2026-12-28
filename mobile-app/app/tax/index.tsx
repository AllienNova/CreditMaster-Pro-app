/**
 * Tax estimate, from the figures typed on this screen.
 *
 * Nothing stores a tax profile yet, so the form starts empty. It used to run
 * by itself for a single Californian earning $300,000 and show the answer as
 * the reader's own.
 *
 * The form and the shared styles are named exports because the other tax
 * screens use them, and every file in this folder becomes a route.
 */

import React, { useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "../../src/components/Button";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { lightTheme as theme } from "../../src/constants/theme";
import { api } from "../../src/services/api/client";

export const FILING_STATUSES = [
  { value: "single", label: "Single" },
  { value: "married_filing_jointly", label: "Married, filing together" },
  { value: "married_filing_separately", label: "Married, filing separately" },
  { value: "head_of_household", label: "Head of household" },
  {
    value: "qualifying_surviving_spouse",
    label: "Qualifying surviving spouse",
  },
] as const;

/** What the server needs to work out a year's tax. */
export interface TaxFigures {
  grossIncome: number;
  filingStatus: string;
  stateOfResidence: string;
  ytd401kContribution: number;
  ytdIraContribution: number;
  ytdHsaContribution: number;
  hasHdhp: boolean;
}

export const LOAD_ERROR = "Something went wrong. Please try again.";

export const formatMoney = (amount: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);

export const formatRate = (rate: number) => `${(rate * 100).toFixed(1)}%`;

/** Deadlines are calendar days, so the phone's time zone must not move them. */
export const formatDay = (isoDate: string) =>
  new Date(isoDate).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

/** A typed amount as a number. Blank is 0, anything unreadable is NaN. */
export const parseAmount = (text: string) =>
  Number(text.replace(/[$,\s]/g, "") || 0);

const isAmount = (value: number) => Number.isFinite(value) && value >= 0;

export function describeFigures(figures: TaxFigures): string {
  const status = FILING_STATUSES.find(
    ({ value }) => value === figures.filingStatus,
  );
  return `${formatMoney(figures.grossIncome)} income, ${status?.label.toLowerCase()}, ${figures.stateOfResidence}`;
}

interface AmountFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

export function AmountField({ label, value, onChange }: AmountFieldProps) {
  return (
    <View style={taxStyles.field}>
      <Text style={taxStyles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={taxStyles.input}
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
      />
    </View>
  );
}

const CHOICE_ICONS = {
  radio: { on: "radio-button-on", off: "radio-button-off" },
  checkbox: { on: "checkbox", off: "square-outline" },
} as const;

interface ChoiceProps {
  label: string;
  selected: boolean;
  role: "radio" | "checkbox";
  onPress: () => void;
}

export function Choice({ label, selected, role, onPress }: ChoiceProps) {
  const icons = CHOICE_ICONS[role];
  return (
    <TouchableOpacity
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={taxStyles.choice}
    >
      <Ionicons
        name={selected ? icons.on : icons.off}
        size={22}
        color={theme.colors.primaryDark}
      />
      <Text style={taxStyles.choiceText}>{label}</Text>
    </TouchableOpacity>
  );
}

interface TaxFiguresFormProps {
  submitLabel: string;
  isLoading: boolean;
  onSubmit: (figures: TaxFigures) => void;
  /** Extra fields that belong to the same submit button. */
  children?: React.ReactNode;
}

export function TaxFiguresForm({
  submitLabel,
  isLoading,
  onSubmit,
  children,
}: TaxFiguresFormProps) {
  const [income, setIncome] = useState("");
  const [filingStatus, setFilingStatus] = useState("");
  const [state, setState] = useState("");
  const [paid401k, setPaid401k] = useState("");
  const [paidIra, setPaidIra] = useState("");
  const [paidHsa, setPaidHsa] = useState("");
  const [hasHdhp, setHasHdhp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = () => {
    const figures: TaxFigures = {
      grossIncome: parseAmount(income),
      filingStatus,
      stateOfResidence: state.trim().toUpperCase(),
      ytd401kContribution: parseAmount(paid401k),
      ytdIraContribution: parseAmount(paidIra),
      ytdHsaContribution: parseAmount(paidHsa),
      hasHdhp,
    };
    const problem = findProblem(figures, income.trim() === "");
    setError(problem);
    if (!problem) onSubmit(figures);
  };

  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        Your figures
      </Text>
      <Text style={taxStyles.muted}>
        We use these for this estimate only. They are not saved.
      </Text>
      <AmountField
        label="Income before tax this year"
        value={income}
        onChange={setIncome}
      />
      <Text style={[taxStyles.label, taxStyles.field]}>Filing status</Text>
      {FILING_STATUSES.map(({ value, label }) => (
        <Choice
          key={value}
          role="radio"
          label={label}
          selected={filingStatus === value}
          onPress={() => setFilingStatus(value)}
        />
      ))}
      <View style={taxStyles.field}>
        <Text style={taxStyles.label}>State, two letters (like CA)</Text>
        <TextInput
          accessibilityLabel="State, two letters"
          style={taxStyles.input}
          value={state}
          onChangeText={setState}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={2}
        />
      </View>
      <AmountField
        label="Paid into a traditional 401(k) this year"
        value={paid401k}
        onChange={setPaid401k}
      />
      <AmountField
        label="Paid into a traditional IRA this year"
        value={paidIra}
        onChange={setPaidIra}
      />
      <AmountField
        label="Paid into an HSA this year"
        value={paidHsa}
        onChange={setPaidHsa}
      />
      <Choice
        role="checkbox"
        label="I have a high-deductible health plan"
        selected={hasHdhp}
        onPress={() => setHasHdhp((current) => !current)}
      />
      {children}
      {error && (
        <Text accessibilityRole="alert" style={taxStyles.error}>
          {error}
        </Text>
      )}
      <Button
        title={submitLabel}
        loading={isLoading}
        disabled={isLoading}
        onPress={handleSubmit}
        style={taxStyles.button}
      />
    </View>
  );
}

/** The first thing to fix, or null. The server checks everything again. */
function findProblem(
  figures: TaxFigures,
  isIncomeBlank: boolean,
): string | null {
  if (isIncomeBlank || !isAmount(figures.grossIncome)) {
    return "Enter your income as a number, 0 or more";
  }
  if (!figures.filingStatus) return "Choose your filing status";
  if (figures.stateOfResidence.length !== 2) {
    return "Enter your state as two letters";
  }
  const paidIn = [
    figures.ytd401kContribution,
    figures.ytdIraContribution,
    figures.ytdHsaContribution,
  ];
  return paidIn.every(isAmount)
    ? null
    : "Enter contributions as numbers, 0 or more";
}

export function EstimateLimits({
  taxYear,
  stateTaxTableYear,
}: {
  taxYear: number;
  stateTaxTableYear: number;
}) {
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        What this estimate leaves out
      </Text>
      <Text style={taxStyles.muted}>
        Federal tax uses {taxYear} IRS figures. State tax uses{" "}
        {stateTaxTableYear} rates, so it may differ from what you owe.
      </Text>
      <Text style={taxStyles.muted}>
        All income is treated as wages. Tax credits, local tax, and the newer
        deductions for tips, overtime and people 65 or older are not included.
        If you enter a 401(k) contribution, we count you as having a plan at
        work, which can reduce or end the deduction for a traditional IRA. If
        you or your spouse has one and you entered nothing, your tax may be
        higher than shown.
      </Text>
      <Text style={taxStyles.muted}>
        This is not tax advice. Check with a tax professional.
      </Text>
    </View>
  );
}

export function ErrorCard({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="alert" style={taxStyles.error}>
        {message}
      </Text>
      {onRetry && (
        <Button
          title="Try again"
          variant="outline"
          onPress={onRetry}
          style={taxStyles.button}
        />
      )}
    </View>
  );
}

export function FigureRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={taxStyles.row}>
      <Text style={taxStyles.rowLabel}>{label}</Text>
      <Text style={taxStyles.rowValue}>{value}</Text>
    </View>
  );
}

interface Analysis {
  stateTaxTableYear: number;
  currentProjection: {
    federalIncomeTax: number;
    stateIncomeTax: number;
    socialSecurityTax: number;
    medicareTax: number;
    additionalMedicareTax: number;
    totalTax: number;
    effectiveRate: number;
    federalMarginalRate: number;
    takeHomePay: number;
  };
  opportunities: {
    strategyCode: string;
    recommendedAction: string;
    potentialTaxSavings: number;
    deadline?: string;
  }[];
  totalPotentialSavings: number;
}

const TOOLS = [
  { href: "/tax/scenarios", label: "Compare what-ifs", icon: "git-compare" },
  { href: "/tax/calendar", label: "Payment dates", icon: "calendar" },
  { href: "/tax/deductions", label: "Deductions", icon: "receipt" },
  { href: "/tax/documents", label: "Documents", icon: "document-text" },
  { href: "/tax/optimizer", label: "Tax tips", icon: "bulb" },
] as const;

export default function TaxOverviewScreen() {
  const router = useRouter();
  const [taxYear] = useState(() => new Date().getFullYear());
  const [figures, setFigures] = useState<TaxFigures | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const runEstimate = async (entered: TaxFigures) => {
    setFigures(entered);
    setAnalysis(null);
    setError(null);
    setIsLoading(true);
    const response = await api.post<Analysis>("/tax/analyze", {
      ...entered,
      taxYear,
    });
    setIsLoading(false);
    if (response.success && response.data) setAnalysis(response.data);
    else setError(response.error?.message ?? LOAD_ERROR);
  };

  return (
    <SafeAreaView style={taxStyles.screen} edges={["top"]}>
      <ScreenHeader title="Tax estimate" />
      <ScrollView
        contentContainerStyle={taxStyles.content}
        keyboardShouldPersistTaps="handled"
      >
        <TaxFiguresForm
          submitLabel="Estimate my tax"
          isLoading={isLoading}
          onSubmit={runEstimate}
        />
        {error && figures && (
          <ErrorCard message={error} onRetry={() => runEstimate(figures)} />
        )}
        {analysis && figures && (
          <>
            <EstimateCard
              analysis={analysis}
              figures={figures}
              taxYear={taxYear}
            />
            <OpportunitiesCard analysis={analysis} />
            <EstimateLimits
              taxYear={taxYear}
              stateTaxTableYear={analysis.stateTaxTableYear}
            />
          </>
        )}
        <View style={taxStyles.card}>
          <Text accessibilityRole="header" style={taxStyles.heading}>
            More tax tools
          </Text>
          {TOOLS.map(({ href, label, icon }) => (
            <TouchableOpacity
              key={href}
              accessibilityRole="link"
              accessibilityLabel={label}
              onPress={() => router.push(href as never)}
              style={taxStyles.choice}
            >
              <Ionicons
                name={icon}
                size={22}
                color={theme.colors.primaryDark}
              />
              <Text style={taxStyles.choiceText}>{label}</Text>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.colors.textSecondary}
              />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function EstimateCard({
  analysis,
  figures,
  taxYear,
}: {
  analysis: Analysis;
  figures: TaxFigures;
  taxYear: number;
}) {
  const { currentProjection: tax, stateTaxTableYear } = analysis;
  const payroll =
    tax.socialSecurityTax + tax.medicareTax + tax.additionalMedicareTax;
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        Your {taxYear} estimate
      </Text>
      <Text style={taxStyles.muted}>
        Based on the figures you entered: {describeFigures(figures)}.
      </Text>
      <Text style={taxStyles.label}>Total tax</Text>
      <Text style={taxStyles.total}>{formatMoney(tax.totalTax)}</Text>
      <FigureRow
        label="Federal income tax"
        value={formatMoney(tax.federalIncomeTax)}
      />
      <FigureRow
        label={`State income tax (${stateTaxTableYear} rates)`}
        value={formatMoney(tax.stateIncomeTax)}
      />
      <FigureRow
        label="Social Security and Medicare"
        value={formatMoney(payroll)}
      />
      <FigureRow
        label="Income after tax"
        value={formatMoney(tax.takeHomePay)}
      />
      <FigureRow
        label="Share of your income that goes to tax"
        value={formatRate(tax.effectiveRate)}
      />
      <FigureRow
        label="Federal rate on your next dollar"
        value={formatRate(tax.federalMarginalRate)}
      />
      <Text style={taxStyles.muted}>
        Income after tax still includes money you put into retirement and health
        accounts.
      </Text>
    </View>
  );
}

function OpportunitiesCard({ analysis }: { analysis: Analysis }) {
  const { opportunities, totalPotentialSavings } = analysis;
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        Room to lower your tax
      </Text>
      <Text style={taxStyles.muted}>
        {opportunities.length === 0
          ? "We found no unused contribution room from the figures you entered."
          : `Using all of it would lower this year's tax by about ${formatMoney(totalPotentialSavings)}. You would have to put the money in, and may pay tax when you take it out.`}
      </Text>
      {opportunities.map((item) => (
        <View key={item.strategyCode} style={taxStyles.item}>
          <Text style={taxStyles.itemTitle}>{item.recommendedAction}</Text>
          <Text style={taxStyles.muted}>
            {item.potentialTaxSavings > 0 &&
              `About ${formatMoney(item.potentialTaxSavings)} less tax on its own. `}
            {item.deadline && `Deadline: ${formatDay(item.deadline)}.`}
          </Text>
        </View>
      ))}
    </View>
  );
}

const { colors, spacing, borderRadius, fontSize, fontWeight } = theme;

export const taxStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backgroundSecondary },
  content: { padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  heading: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  muted: { fontSize: fontSize.sm, lineHeight: 20, color: colors.gray600 },
  field: { marginTop: spacing.sm },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.gray400,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.md,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  choice: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  choiceText: { flex: 1, fontSize: fontSize.md, color: colors.text },
  button: { marginTop: spacing.sm },
  error: { fontSize: fontSize.sm, color: "#B91C1C" },
  total: {
    fontSize: fontSize.xxxl,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowLabel: { flex: 1, fontSize: fontSize.sm, color: colors.gray600 },
  rowValue: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  item: {
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.xs,
  },
  itemTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
    color: colors.text,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
