/**
 * The parts of a letter's form that strategy and template letters share
 * (ADR-0020). The server declares what each letter asks for; these render the
 * declaration, so the two screens cannot drift from it, or from each other.
 */
import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { Stack, useNavigation } from "expo-router";
import { colors, lightTheme } from "../../constants/theme";
import type { InquiryBureau } from "../../services/api/creditRepair";
import type { LetterInput } from "../../services/api/types";
import type { LetterResult } from "../../store/disputeStore";

export const BUREAU_OPTIONS: { id: InquiryBureau; label: string }[] = [
  { id: "experian", label: "Experian" },
  { id: "equifax", label: "Equifax" },
  { id: "transunion", label: "TransUnion" },
];

/** An input allowed more than this many characters gets a multi-line box. */
const MULTILINE_FROM = 200;
const ACCOUNT_LAST4_LABEL = "The last four digits of the account number";

/** Every required input holds something other than blanks. */
export function requiredInputsGiven(inputs: LetterInput[], values: Record<string, string>): boolean {
  return inputs.every((input) => !input.required || (values[input.key] ?? "").trim() !== "");
}

/** The values to send: trimmed, with blank ones left out (an optional blank drops its line). */
export function givenValues(inputs: LetterInput[], values: Record<string, string>): Record<string, string> {
  const given: Record<string, string> = {};
  for (const input of inputs) {
    const value = (values[input.key] ?? "").trim();
    if (value) given[input.key] = value;
  }
  return given;
}

/** Either nothing or exactly four digits: the route refuses anything else. */
export function isAccountLast4(value: string): boolean {
  return value === "" || /^\d{4}$/.test(value);
}

const LEAVE_TITLE = "Your letter is still being written";
const LEAVE_MESSAGE = "If you leave now, the letter still uses your credits and you won't see it.";

/**
 * While a paid letter is being written, leaving asks first: the server charges
 * for a letter it has written whether or not anyone is there to see it. The
 * screen's own Back and Android's back button ask; the iOS back swipe, which
 * cannot ask, is off meanwhile. A letter lost to a dropped answer is the
 * server's to keep for the same request (the paid-letter idempotency item).
 */
export function ConfirmLeaveWhileWriting({ writing }: { writing: boolean }) {
  const navigation = useNavigation();

  useEffect(() => {
    if (!writing) return undefined;
    return navigation.addListener("beforeRemove", (event) => {
      event.preventDefault();
      Alert.alert(LEAVE_TITLE, LEAVE_MESSAGE, [
        { text: "Stay", style: "cancel" },
        { text: "Leave", style: "destructive", onPress: () => navigation.dispatch(event.data.action) },
      ]);
    });
  }, [navigation, writing]);

  return <Stack.Screen options={{ gestureEnabled: !writing }} />;
}

/** Tells the user why no letter came back. A request made while another was on its way says nothing. */
export function alertLetterNotWritten(result: LetterResult, openProfile: () => void): void {
  if (result.written || result.reason === "in_progress") return;
  if (result.reason === "profile_incomplete") {
    Alert.alert("Add your name and address", result.message, [
      { text: "Not now", style: "cancel" },
      { text: "Open Profile", onPress: openProfile },
    ]);
    return;
  }
  Alert.alert("Letter not written", result.message);
}

/** The input's name as a screen reader says it: the label, and "optional" as shown beside it. */
function spokenLabel(text: string, optional: boolean): string {
  return optional ? `${text}, optional` : text;
}

function FieldLabel({ text, optional }: { text: string; optional: boolean }) {
  return (
    <Text style={styles.label}>
      {text}
      {optional ? <Text style={styles.optional}>{"  "}Optional</Text> : null}
    </Text>
  );
}

export function LetterInputFields({
  inputs,
  values,
  onChange,
  disabled = false,
}: {
  inputs: LetterInput[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  /** While a letter is being written from these values. */
  disabled?: boolean;
}) {
  return (
    <>
      {inputs.map((input) => {
        const multiline = input.maxLength > MULTILINE_FROM;
        return (
          <View key={input.key} style={styles.field}>
            <FieldLabel text={input.label} optional={!input.required} />
            <TextInput
              style={[styles.input, multiline && styles.multiline]}
              value={values[input.key] ?? ""}
              onChangeText={(text) => onChange(input.key, text)}
              editable={!disabled}
              maxLength={input.maxLength}
              multiline={multiline}
              numberOfLines={multiline ? 4 : 1}
              accessibilityLabel={spokenLabel(input.label, !input.required)}
              accessibilityState={{ disabled }}
              placeholderTextColor={lightTheme.colors.textSecondary}
            />
          </View>
        );
      })}
    </>
  );
}

export function BureauChoice({
  value,
  onChange,
  label,
  disabled = false,
}: {
  value: InquiryBureau | null;
  onChange: (bureau: InquiryBureau) => void;
  /** The question the choice answers, as a screen reader names the group. */
  label: string;
  disabled?: boolean;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.bureaus}>
      {BUREAU_OPTIONS.map((bureau) => {
        const selected = value === bureau.id;
        const color = colors.bureaus[bureau.id];
        return (
          <Pressable
            key={bureau.id}
            style={[styles.bureau, selected && { borderColor: color }]}
            onPress={() => onChange(bureau.id)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            accessibilityLabel={bureau.label}
          >
            <View style={[styles.bureauDot, { backgroundColor: color }]} />
            <Text style={styles.bureauLabel}>{bureau.label}</Text>
            {selected ? <Ionicons name="checkmark-circle" size={20} color={color} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function AccountLast4Field({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.field}>
      <FieldLabel text={ACCOUNT_LAST4_LABEL} optional />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, ""))}
        editable={!disabled}
        keyboardType="number-pad"
        maxLength={4}
        accessibilityLabel={spokenLabel(ACCOUNT_LAST4_LABEL, true)}
        accessibilityState={{ disabled }}
        placeholderTextColor={lightTheme.colors.textSecondary}
      />
      {isAccountLast4(value) ? null : <Text style={styles.hint}>Enter all four digits, or leave it empty.</Text>}
    </View>
  );
}

/**
 * Share and Copy for a written letter. Copy says so only once the clipboard
 * holds the letter: the template screen used to say "Copied!" and copy nothing.
 */
export function LetterActions({ letter }: { letter: string }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  const share = async () => {
    try {
      await Share.share({ message: letter });
    } catch {
      Alert.alert("Could not share the letter", "Try again, or select the letter on screen to copy it.");
    }
  };

  const copyLetter = async () => {
    let copied = false;
    try {
      copied = await Clipboard.setStringAsync(letter);
    } catch {
      copied = false;
    }
    setCopy(copied ? "copied" : "failed");
    AccessibilityInfo.announceForAccessibility(copied ? "Letter copied" : "Could not copy the letter");
  };

  return (
    <View>
      <View style={styles.actions}>
        <TouchableOpacity style={styles.action} onPress={() => void share()} accessibilityRole="button">
          <Ionicons name="share-outline" size={20} color={lightTheme.colors.primary} />
          <Text style={styles.actionText}>Share Letter</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.action} onPress={() => void copyLetter()} accessibilityRole="button">
          <Ionicons name="copy-outline" size={20} color={lightTheme.colors.primary} />
          <Text style={styles.actionText}>Copy Letter</Text>
        </TouchableOpacity>
      </View>
      {copy === "idle" ? null : (
        <Text style={copy === "copied" ? styles.copied : styles.hint}>
          {copy === "copied" ? "Letter copied." : "Could not copy the letter. Select it on screen to copy it."}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 16 },
  label: { fontSize: 14, fontWeight: "500", color: lightTheme.colors.text, marginBottom: 6 },
  optional: { fontSize: 12, fontWeight: "400", color: lightTheme.colors.textSecondary },
  input: {
    backgroundColor: lightTheme.colors.background,
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    color: lightTheme.colors.text,
    borderWidth: 1,
    borderColor: lightTheme.colors.border,
  },
  multiline: { height: 100, textAlignVertical: "top" },
  hint: { fontSize: 13, color: lightTheme.colors.error, marginTop: 6 },
  bureaus: { gap: 8 },
  bureau: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: lightTheme.colors.border,
    backgroundColor: lightTheme.colors.background,
  },
  bureauDot: { width: 10, height: 10, borderRadius: 5 },
  bureauLabel: { flex: 1, fontSize: 16, color: lightTheme.colors.text },
  actions: { flexDirection: "row", gap: 12 },
  action: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: lightTheme.colors.border,
  },
  actionText: { fontSize: 15, fontWeight: "600", color: lightTheme.colors.primary },
  copied: { fontSize: 13, color: lightTheme.colors.success, marginTop: 8 },
});
