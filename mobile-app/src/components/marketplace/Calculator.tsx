/**
 * One calculator: its boxes and what they work out to.
 *
 * The boxes start empty. The old screen opened on sliders set to figures such
 * as a $10,000 loan at 7.5%, which read as the person's own numbers. Nothing is
 * worked out until every box has a number that was typed in.
 */
import React, { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { lightTheme as theme } from "../../constants/theme";
import { type FieldRule, parseEntry } from "./loan-math";
import { Body, Fact, Panel, Problem } from "./ui";

export interface CalculatorField extends FieldRule {
  id: string;
  unit: string;
}

export type CalculatorResult =
  | { facts: { label: string; value: string }[]; note?: string }
  /** The numbers are fine one by one but have no answer together. */
  | { problem: string };

export interface CalculatorSpec {
  title: string;
  note?: string;
  fields: CalculatorField[];
  /** Called only when every box holds an allowed number. */
  work: (values: Record<string, number>) => CalculatorResult;
}

export function Calculator({ spec }: { spec: CalculatorSpec }) {
  const [entries, setEntries] = useState<Record<string, string>>({});

  const values: Record<string, number> = {};
  const problems: Record<string, string> = {};
  for (const field of spec.fields) {
    const parsed = parseEntry(entries[field.id] ?? "", field);
    if (parsed.value !== null) values[field.id] = parsed.value;
    else if (parsed.error) problems[field.id] = parsed.error;
  }
  const ready = spec.fields.every((field) => field.id in values);
  const result = ready ? spec.work(values) : null;

  return (
    <>
      <Panel title={spec.title}>
        {spec.fields.map((field) => (
          <View key={field.id} style={styles.field}>
            <Text style={styles.label}>
              {field.label} ({field.unit})
            </Text>
            <TextInput
              style={[styles.input, problems[field.id] && styles.inputWrong]}
              value={entries[field.id] ?? ""}
              onChangeText={(value) =>
                setEntries((now) => ({ ...now, [field.id]: value }))
              }
              keyboardType="decimal-pad"
              accessibilityLabel={`${field.label}, in ${field.unit}`}
              accessibilityHint={problems[field.id]}
            />
            {problems[field.id] ? (
              <Problem>{problems[field.id]}</Problem>
            ) : null}
          </View>
        ))}
        {spec.note ? <Body>{spec.note}</Body> : null}
      </Panel>

      <View accessibilityLiveRegion="polite">
        {result === null ? (
          <Body>Fill in every box to see the result.</Body>
        ) : "problem" in result ? (
          <Problem>{result.problem}</Problem>
        ) : (
          <Panel title="Based on what you entered">
            {result.facts.map((fact) => (
              <Fact key={fact.label} {...fact} />
            ))}
            {result.note ? <Body>{result.note}</Body> : null}
          </Panel>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: theme.spacing.xs },
  label: { fontSize: 15, fontWeight: "600", color: theme.colors.text },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.colors.textSecondary,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    fontSize: 16,
    color: theme.colors.text,
  },
  inputWrong: { borderWidth: 2, borderColor: theme.colors.error },
});
