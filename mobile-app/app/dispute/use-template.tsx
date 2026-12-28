/**
 * A template letter (ADR-0020): one of the fixed letters in the server's
 * catalogue, filled from the inputs the template declares. The server signs
 * and addresses it from the profile and the bureau's dispute address and calls
 * no model, so it costs nothing.
 *
 * Until 2026-10-24 this screen asked for the user's name and address itself,
 * built a letter on the device whenever the server did not answer (with its
 * own copy of the bureaus' addresses) and showed it as the server's, said a
 * dispute was saved when the save had failed, titled one "Unknown" when it had
 * no creditor, said "Copied!" without copying, and its Send said the dispute
 * had been submitted to the bureau, which Fynvita does not do.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme } from "../../src/constants/theme";
import { disputeResourcesApi } from "../../src/services/api/disputes";
import type { InquiryBureau } from "../../src/services/api/creditRepair";
import type { DisputeTemplate } from "../../src/services/api/types";
import { useDisputeStore } from "../../src/store/disputeStore";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import {
  AccountLast4Field,
  BUREAU_OPTIONS,
  BureauChoice,
  LetterActions,
  LetterInputFields,
  alertLetterNotWritten,
  givenValues,
  isAccountLast4,
  requiredInputsGiven,
} from "../../src/components/disputes/LetterForm";

type Load =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; template: DisputeTemplate };

/** A written letter, with what it was written from: a save files exactly this. */
interface Written {
  text: string;
  bureau: InquiryBureau;
  item: string;
}

type Save = "idle" | "saving" | "failed" | { savedAs: string };

const COULD_NOT_LOAD = "We could not load this template.";
const BUREAU_QUESTION = "Which bureau is it to?";

function bureauName(bureau: InquiryBureau): string {
  return BUREAU_OPTIONS.find((b) => b.id === bureau)?.label ?? bureau;
}

/** Keyed by the template, so another template opened on this screen starts clean. */
export default function UseTemplateScreen() {
  const { templateId, templateName } = useLocalSearchParams<{
    templateId: string;
    templateName: string;
  }>();
  return (
    <TemplateLetter
      key={templateId}
      templateId={templateId}
      templateName={templateName}
    />
  );
}

function TemplateLetter({
  templateId,
  templateName,
}: {
  templateId?: string;
  templateName?: string;
}) {
  const router = useRouter();
  const { generateTemplateLetter, isGeneratingLetter, createDispute } =
    useDisputeStore();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [values, setValues] = useState<Record<string, string>>({});
  const [bureau, setBureau] = useState<InquiryBureau | null>(null);
  const [accountLast4, setAccountLast4] = useState("");
  const [written, setWritten] = useState<Written | null>(null);
  const [save, setSave] = useState<Save>("idle");
  // A second tap can reach the handler before the disabled Save does: the
  // press handler is reconfigured after the render (usePressability's effect).
  const saving = useRef(false);
  const title = templateName || "Use Template";

  const fetchTemplate = useCallback(async () => {
    setLoad({ status: "loading" });
    try {
      const res = await disputeResourcesApi.getTemplate(templateId || "");
      setLoad(
        res.success && res.data?.template
          ? { status: "ready", template: res.data.template }
          : { status: "failed" },
      );
    } catch {
      setLoad({ status: "failed" });
    }
  }, [templateId]);

  useEffect(() => {
    void fetchTemplate();
  }, [fetchTemplate]);

  if (load.status === "loading")
    return <ScreenLoading title={title} message="Loading the template…" />;
  if (load.status === "failed") {
    return (
      <ScreenError
        title={title}
        message={COULD_NOT_LOAD}
        onRetry={() => void fetchTemplate()}
      />
    );
  }

  const { template } = load;
  const { inputs, referencesAccount, itemInput } = template.letter;
  const canWrite =
    requiredInputsGiven(inputs, values) &&
    bureau !== null &&
    isAccountLast4(accountLast4) &&
    !isGeneratingLetter;

  const writeLetter = async () => {
    if (!bureau) return;
    const variables = givenValues(inputs, values);
    const result = await generateTemplateLetter({
      templateId: template.id,
      variables,
      bureau,
      ...(referencesAccount && accountLast4
        ? { accountNumber: accountLast4 }
        : {}),
    });
    if (result.written) {
      setWritten({
        text: result.letter,
        bureau,
        item: variables[itemInput] ?? "",
      });
      setSave("idle");
      return;
    }
    alertLetterNotWritten(result, () => router.push("/settings/profile"));
  };

  const saveDispute = async (letter: Written) => {
    if (saving.current) return;
    saving.current = true;
    setSave("saving");
    try {
      const dispute = await createDispute({
        bureau: letter.bureau,
        // POST /api/disputes creates a draft; nothing is sent to the bureau.
        status: "draft",
        itemType: template.category.id,
        creditorName: letter.item,
        disputeReason: template.scenario,
        letterContent: letter.text,
      });
      setSave(dispute ? { savedAs: dispute.id } : "failed");
    } finally {
      saving.current = false;
    }
  };

  if (written && typeof save === "object") {
    return (
      <View style={[styles.container, styles.centered]}>
        <Ionicons
          name="checkmark-circle"
          size={72}
          color={lightTheme.colors.success}
        />
        <Text style={styles.savedTitle}>Saved to your disputes</Text>
        <Text style={styles.savedText}>
          It is a draft. Fynvita does not mail letters: share or print this
          letter, mail it to {bureauName(written.bureau)}, then mark the dispute
          as mailed.
        </Text>
        <TouchableOpacity
          style={[styles.actionButton, styles.wide]}
          onPress={() => router.push(`/dispute/${save.savedAs}` as never)}
          accessibilityRole="button"
        >
          <Text style={styles.actionButtonText}>View Dispute</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.secondaryButton, styles.wide]}
          onPress={() => router.back()}
          accessibilityRole="button"
        >
          <Text style={styles.secondaryButtonText}>Done</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (written) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => setWritten(null)}
            disabled={save === "saving"}
            accessibilityRole="button"
            accessibilityLabel="Back"
            accessibilityState={{ disabled: save === "saving" }}
          >
            <Ionicons
              name="arrow-back"
              size={24}
              color={lightTheme.colors.text}
            />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Your Letter</Text>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView style={styles.content}>
          <Text style={styles.toLine}>To {bureauName(written.bureau)}</Text>
          <View style={styles.letterBox}>
            <Text style={styles.letterText} selectable>
              {written.text}
            </Text>
          </View>
          <View style={{ height: 40 }} />
        </ScrollView>

        <View style={styles.footer}>
          <Text style={styles.footerNote}>
            Fynvita has not sent this letter or filed a dispute. Share it to
            send or keep a copy.
          </Text>
          <LetterActions letter={written.text} />
          {save === "failed" ? (
            <Text style={styles.error} accessibilityRole="alert">
              We couldn&apos;t save your dispute. Check your connection and try
              again. Your letter is still here.
            </Text>
          ) : null}
          <Pressable
            style={({ pressed }) => [
              styles.actionButton,
              pressed && styles.pressed,
              save === "saving" && styles.buttonDisabled,
            ]}
            onPress={() => void saveDispute(written)}
            disabled={save === "saving"}
            accessibilityRole="button"
            accessibilityState={{
              disabled: save === "saving",
              busy: save === "saving",
            }}
          >
            {save === "saving" ? (
              <ActivityIndicator
                size="small"
                color={lightTheme.colors.textInverse}
              />
            ) : null}
            <Text style={styles.actionButtonText}>
              {save === "saving" ? "Saving…" : "Save to My Disputes"}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons
            name="arrow-back"
            size={24}
            color={lightTheme.colors.text}
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.section}>
          <View style={styles.metaRow}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{template.tone}</Text>
            </View>
          </View>
          <Text style={styles.scenario}>{template.scenario}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{BUREAU_QUESTION}</Text>
          <BureauChoice
            value={bureau}
            onChange={setBureau}
            label={BUREAU_QUESTION}
            disabled={isGeneratingLetter}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>What the letter says</Text>
          <LetterInputFields
            inputs={inputs}
            values={values}
            onChange={(key, value) =>
              setValues((prev) => ({ ...prev, [key]: value }))
            }
            disabled={isGeneratingLetter}
          />
          {referencesAccount ? (
            <AccountLast4Field
              value={accountLast4}
              onChange={setAccountLast4}
              disabled={isGeneratingLetter}
            />
          ) : null}
        </View>

        {template.requiredDocuments.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Gather these to mail with it
            </Text>
            {template.requiredDocuments.map((doc) => (
              <Text key={doc} style={styles.listItem}>
                • {doc}
              </Text>
            ))}
          </View>
        ) : null}

        {template.bestPractices.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Best practices</Text>
            {template.bestPractices.map((tip) => (
              <Text key={tip} style={styles.listItem}>
                • {tip}
              </Text>
            ))}
          </View>
        ) : null}

        <Text style={styles.note}>
          The letter is signed with the name in your profile, and the address
          there is its return address. Writing it uses no credits.
        </Text>
        <View style={{ height: 100 }} />
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={({ pressed }) => [
            styles.actionButton,
            pressed && styles.pressed,
            !canWrite && styles.buttonDisabled,
          ]}
          onPress={() => void writeLetter()}
          disabled={!canWrite}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canWrite, busy: isGeneratingLetter }}
        >
          {isGeneratingLetter ? (
            <ActivityIndicator
              size="small"
              color={lightTheme.colors.textInverse}
            />
          ) : (
            <Ionicons
              name="document-text-outline"
              size={20}
              color={lightTheme.colors.textInverse}
            />
          )}
          <Text style={styles.actionButtonText}>
            {isGeneratingLetter ? "Writing…" : "Write Letter"}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: lightTheme.colors.background },
  centered: {
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    paddingTop: 48,
    backgroundColor: lightTheme.colors.surface,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: lightTheme.colors.text,
    flex: 1,
    marginHorizontal: 16,
  },
  content: { flex: 1, padding: 16 },
  section: {
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: lightTheme.colors.text,
    marginBottom: 12,
  },
  metaRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: lightTheme.colors.background,
    borderRadius: 12,
  },
  badgeText: {
    fontSize: 12,
    color: lightTheme.colors.textSecondary,
    textTransform: "capitalize",
  },
  scenario: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
    lineHeight: 20,
  },
  listItem: {
    fontSize: 14,
    color: lightTheme.colors.text,
    lineHeight: 20,
    marginBottom: 6,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: lightTheme.colors.textSecondary,
    paddingHorizontal: 4,
  },
  toLine: {
    fontSize: 14,
    fontWeight: "600",
    color: lightTheme.colors.textSecondary,
    marginBottom: 8,
  },
  letterBox: {
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 8,
    padding: 12,
  },
  letterText: {
    fontSize: 13,
    color: lightTheme.colors.text,
    lineHeight: 20,
    fontFamily: "monospace",
  },
  footer: {
    padding: 16,
    gap: 12,
    backgroundColor: lightTheme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: lightTheme.colors.border,
  },
  footerNote: {
    fontSize: 13,
    lineHeight: 18,
    color: lightTheme.colors.textSecondary,
  },
  error: { fontSize: 13, lineHeight: 18, color: lightTheme.colors.error },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: lightTheme.colors.primary,
    padding: 16,
    borderRadius: 12,
    gap: 8,
  },
  actionButtonText: {
    color: lightTheme.colors.textInverse,
    fontSize: 16,
    fontWeight: "600",
  },
  buttonDisabled: { opacity: 0.6 },
  pressed: { opacity: 0.8 },
  secondaryButton: {
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: lightTheme.colors.border,
  },
  secondaryButtonText: {
    color: lightTheme.colors.text,
    fontSize: 16,
    fontWeight: "600",
  },
  savedTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: lightTheme.colors.text,
  },
  savedText: {
    fontSize: 15,
    lineHeight: 22,
    color: lightTheme.colors.textSecondary,
    textAlign: "center",
  },
  wide: { alignSelf: "stretch" },
});
