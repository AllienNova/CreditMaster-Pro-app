/**
 * Transaction rules: list, create, switch off and delete.
 *
 * GET/POST /api/financial/transaction-rules and PATCH/DELETE on {id} store the
 * rules. Nothing on the server runs them over transactions yet (applyRules has
 * no caller, so match_count never moves). The screen says that, and shows no
 * match counts.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { BottomSheet } from "../../src/components/BottomSheet";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { LoadProblem } from "../../src/components/settings/LoadProblem";
import {
  transactionRuleApi,
  type CreateTransactionRuleInput,
  type WebRuleAction,
  type WebRuleCondition,
  type WebTransactionRule,
} from "../../src/services/api/financial";

/** The kinds this form can create. */
const CONDITION_OPTIONS = [
  { value: "merchant_contains", label: "Merchant contains" },
  { value: "amount_greater_than", label: "Amount greater than" },
  { value: "amount_less_than", label: "Amount less than" },
  { value: "category_equals", label: "Category is" },
];

const ACTION_OPTIONS = [
  { value: "set_category", label: "Set category" },
  { value: "add_tag", label: "Add tag" },
  { value: "mark_tax_deductible", label: "Mark tax deductible" },
];

const CATEGORY_OPTIONS = [
  "Food & Dining",
  "Shopping",
  "Transportation",
  "Entertainment",
  "Bills & Utilities",
  "Health & Fitness",
  "Travel",
  "Income",
  "Transfer",
  "Uncategorized",
].map((name) => ({ value: name, label: name }));

/**
 * Every kind the server stores: a rule made elsewhere can carry one this form
 * does not offer.
 */
const CONDITION_LABELS: Record<string, string> = {
  merchant_contains: "Merchant contains",
  merchant_equals: "Merchant is",
  merchant_starts_with: "Merchant starts with",
  amount_equals: "Amount is",
  amount_greater_than: "Amount greater than",
  amount_less_than: "Amount less than",
  amount_between: "Amount between",
  category_equals: "Category is",
  date_range: "Date between",
  account_equals: "Account is",
  description_contains: "Description contains",
};

const ACTION_LABELS: Record<string, string> = {
  set_category: "Set category to",
  add_tag: "Add tag",
  remove_tag: "Remove tag",
  mark_tax_deductible: "Mark tax deductible",
  split: "Split the transaction",
  ignore: "Ignore the transaction",
  rename_merchant: "Rename merchant to",
  set_note: "Set note to",
};

const labelFor = (labels: Record<string, string>, type: string): string =>
  labels[type] ?? type.replace(/_/g, " ");

function describeCondition(condition: WebRuleCondition): string {
  const second =
    condition.secondaryValue === undefined
      ? ""
      : ` and ${condition.secondaryValue}`;
  return `${labelFor(CONDITION_LABELS, condition.type)} ${condition.value}${second}`;
}

function describeAction(action: WebRuleAction): string {
  const label = labelFor(ACTION_LABELS, action.type);
  // Mark, split and ignore carry a flag, not something to read out.
  return ["mark_tax_deductible", "split", "ignore"].includes(action.type)
    ? label
    : `${label} ${action.value}`;
}

const isAmount = (type: string) => type.startsWith("amount");

function OptionRow({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: { value: string; label: string }[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <View
      style={styles.field}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.chipRow}>
        {options.map((option) => {
          const checked = option.value === selected;
          return (
            <TouchableOpacity
              key={option.value}
              onPress={() => onSelect(option.value)}
              style={[styles.chip, checked && styles.chipActive]}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked }}
            >
              <Text style={[styles.chipText, checked && styles.chipTextActive]}>
                {checked ? "✓ " : ""}
                {option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function TextField({
  label,
  value,
  placeholder,
  numeric = false,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  numeric?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textSecondary}
        keyboardType={numeric ? "decimal-pad" : "default"}
        accessibilityLabel={label}
      />
    </View>
  );
}

const EMPTY_FORM = {
  name: "",
  conditionType: "merchant_contains",
  conditionValue: "",
  actionType: "set_category",
  category: "Uncategorized",
  tag: "",
};

/** The rule to send, or what is still missing. */
function toRule(
  form: typeof EMPTY_FORM,
): { rule: CreateTransactionRuleInput } | { problem: string } {
  const name = form.name.trim();
  const raw = form.conditionValue.trim();
  const tag = form.tag.trim();
  if (!name) return { problem: "Give this rule a name." };
  if (!raw) return { problem: "Say what the rule should look for." };

  let value: string | number = raw;
  if (isAmount(form.conditionType)) {
    value = Number(raw.replace(/[$,]/g, ""));
    if (!Number.isFinite(value) || value < 0) {
      return { problem: "Enter the amount as a number, such as 50." };
    }
  }

  let action: WebRuleAction = { type: form.actionType, value: true };
  if (form.actionType === "set_category") {
    action = { type: "set_category", value: form.category };
  } else if (form.actionType === "add_tag") {
    if (!tag) return { problem: "Enter the tag to add." };
    action = { type: "add_tag", value: tag };
  }

  return {
    rule: {
      name,
      conditions: [{ type: form.conditionType, value }],
      conditionLogic: "AND",
      actions: [action],
      isActive: true,
    },
  };
}

/** Mounted only while open, so it always starts blank. */
function RuleForm({
  onCancel,
  onSaved,
}: {
  onCancel: () => void;
  onSaved: (rule: WebTransactionRule) => void;
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const update = (next: Partial<typeof EMPTY_FORM>) => {
    setProblem(null);
    setForm((prev) => ({ ...prev, ...next }));
  };

  const save = async () => {
    if (savingRef.current) return;
    const built = toRule(form);
    if ("problem" in built) {
      setProblem(built.problem);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setProblem(null);
    const res = await transactionRuleApi.create(built.rule);
    savingRef.current = false;
    setSaving(false);
    if (res.success && res.data?.rule) {
      onSaved(res.data.rule);
    } else {
      // The form stays open with everything that was typed.
      setProblem("We couldn't save this rule. Please try again.");
    }
  };

  const amount = isAmount(form.conditionType);

  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <TextField
        label="Rule name"
        value={form.name}
        placeholder="For example, Coffee shops"
        onChange={(name) => update({ name })}
      />
      <OptionRow
        label="When"
        options={CONDITION_OPTIONS}
        selected={form.conditionType}
        onSelect={(conditionType) => update({ conditionType })}
      />
      <TextField
        label={amount ? "Amount" : "Text to look for"}
        value={form.conditionValue}
        placeholder={amount ? "50" : "starbucks"}
        numeric={amount}
        onChange={(conditionValue) => update({ conditionValue })}
      />
      <OptionRow
        label="Then"
        options={ACTION_OPTIONS}
        selected={form.actionType}
        onSelect={(actionType) => update({ actionType })}
      />
      {form.actionType === "set_category" ? (
        <OptionRow
          label="Category"
          options={CATEGORY_OPTIONS}
          selected={form.category}
          onSelect={(category) => update({ category })}
        />
      ) : null}
      {form.actionType === "add_tag" ? (
        <TextField
          label="Tag"
          value={form.tag}
          placeholder="recurring"
          onChange={(tag) => update({ tag })}
        />
      ) : null}
      {problem ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.problem}
        >
          {problem}
        </Text>
      ) : null}
      <Button title="Save rule" loading={saving} onPress={() => void save()} />
      <Button
        title="Cancel"
        variant="ghost"
        disabled={saving}
        onPress={onCancel}
      />
    </ScrollView>
  );
}

export default function TransactionRulesScreen() {
  // null means the rules could not be read, which is not "no rules".
  const [rules, setRules] = useState<WebTransactionRule[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await transactionRuleApi.getAll();
    setRules(res.success && res.data ? (res.data.rules ?? []) : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (rule: WebTransactionRule) => {
    setBusyId(rule.id);
    const isActive = !rule.isActive;
    const res = await transactionRuleApi.update(rule.id, { isActive });
    setBusyId(null);
    if (!res.success) {
      Alert.alert(
        "Could not change the rule",
        `${rule.name} is still ${rule.isActive ? "on" : "off"}. Please try again.`,
      );
      return;
    }
    setRules(
      (prev) =>
        prev?.map((r) => (r.id === rule.id ? { ...r, isActive } : r)) ?? prev,
    );
  };

  const remove = async (rule: WebTransactionRule) => {
    setBusyId(rule.id);
    const res = await transactionRuleApi.remove(rule.id);
    setBusyId(null);
    if (!res.success) {
      Alert.alert(
        "Could not delete the rule",
        `${rule.name} was not deleted. Please try again.`,
      );
      return;
    }
    setRules((prev) => prev?.filter((r) => r.id !== rule.id) ?? prev);
  };

  const confirmRemove = (rule: WebTransactionRule) => {
    Alert.alert("Delete rule", `Delete ${rule.name}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => void remove(rule),
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Transaction Rules" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          Save rules for how your transactions should be sorted. Rules are not
          applied to your transactions yet. We keep them for when they are.
        </Text>

        {loading ? (
          <ActivityIndicator
            color={theme.colors.primary}
            accessibilityLabel="Loading your rules"
          />
        ) : !rules ? (
          <LoadProblem
            message="We could not load your rules."
            onRetry={() => void load()}
          />
        ) : (
          <>
            {rules.length === 0 ? (
              <Text style={styles.empty}>No rules yet.</Text>
            ) : null}
            {rules.map((rule) => (
              <Card key={rule.id} style={styles.rule}>
                <View style={styles.ruleHeader}>
                  <Text style={styles.ruleName}>{rule.name}</Text>
                  <Switch
                    value={rule.isActive}
                    disabled={busyId !== null}
                    onValueChange={() => void toggle(rule)}
                    accessibilityRole="switch"
                    accessibilityLabel={`${rule.name} rule`}
                    accessibilityState={{
                      checked: rule.isActive,
                      disabled: busyId !== null,
                    }}
                    trackColor={{
                      false: theme.colors.borderDark,
                      true: theme.colors.primaryDark,
                    }}
                  />
                </View>
                <Text style={styles.ruleText}>
                  When:{" "}
                  {rule.conditions
                    .map(describeCondition)
                    .join(rule.conditionLogic === "OR" ? " or " : " and ")}
                </Text>
                <Text style={styles.ruleText}>
                  Then: {rule.actions.map(describeAction).join(", ")}
                </Text>
                <TouchableOpacity
                  style={styles.delete}
                  disabled={busyId !== null}
                  onPress={() => confirmRemove(rule)}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${rule.name} rule`}
                  accessibilityState={{
                    disabled: busyId !== null,
                    busy: busyId === rule.id,
                  }}
                >
                  <Text style={styles.deleteText}>Delete</Text>
                </TouchableOpacity>
              </Card>
            ))}
            <Button title="Add a rule" onPress={() => setSheetVisible(true)} />
          </>
        )}
      </ScrollView>

      <BottomSheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        title="Add a rule"
        height={600}
      >
        {sheetVisible ? (
          <RuleForm
            onCancel={() => setSheetVisible(false)}
            onSaved={(rule) => {
              setRules((prev) => [...(prev ?? []), rule]);
              setSheetVisible(false);
            }}
          />
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingBottom: 40 },
  intro: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.lg,
  },
  empty: {
    fontSize: 15,
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  rule: { marginBottom: theme.spacing.md },
  ruleHeader: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  ruleName: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
    marginRight: 12,
  },
  ruleText: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.text,
    marginTop: 4,
  },
  delete: {
    alignSelf: "flex-end",
    minHeight: 44,
    minWidth: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  deleteText: { fontSize: 14, fontWeight: "500", color: theme.colors.error },
  field: { marginBottom: theme.spacing.md },
  fieldLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: 6,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.colors.borderDark,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
    color: theme.colors.text,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderDark,
  },
  chipActive: { borderWidth: 2, borderColor: theme.colors.primaryDark },
  chipText: { fontSize: 14, color: theme.colors.text },
  chipTextActive: { fontWeight: "600" },
  problem: {
    fontSize: 14,
    color: theme.colors.error,
    marginBottom: theme.spacing.sm,
  },
});
