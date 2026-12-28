/**
 * A strategy letter (ADR-0020). The strategy declares what its letter asks for
 * and who it goes to; this screen renders that declaration and nothing of its
 * own. Until 2026-10-24 it asked for a list of its own (seven fields for
 * strategies whose prompts read 25), never asked who a company letter went to,
 * and sent the account number in full.
 *
 * The server signs the letter from the profile and writes its frame; a model
 * writes the body. It costs credits, so the request is never queued or retried
 * (the store guards against a second tap).
 */
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme } from "../../src/constants/theme";
import { disputeResourcesApi } from "../../src/services/api/disputes";
import type { InquiryBureau } from "../../src/services/api/creditRepair";
import type { DisputeStrategy } from "../../src/services/api/types";
import { useDisputeStore } from "../../src/store/disputeStore";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import {
  AccountLast4Field,
  BureauChoice,
  ConfirmLeaveWhileWriting,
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
  | { status: "ready"; strategy: DisputeStrategy };

const COULD_NOT_LOAD = "We could not load this strategy.";
const BUREAU_QUESTION = "Which bureau is it to?";

/** Keyed by the strategy, so another strategy opened on this screen starts clean. */
export default function UseStrategyScreen() {
  const { strategyId, strategyName } = useLocalSearchParams<{
    strategyId: string;
    strategyName: string;
  }>();
  return (
    <StrategyLetter
      key={strategyId}
      strategyId={strategyId}
      strategyName={strategyName}
    />
  );
}

function StrategyLetter({
  strategyId,
  strategyName,
}: {
  strategyId?: string;
  strategyName?: string;
}) {
  const router = useRouter();
  const { generateStrategyLetter, isGeneratingLetter } = useDisputeStore();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [values, setValues] = useState<Record<string, string>>({});
  const [bureau, setBureau] = useState<InquiryBureau | null>(null);
  const [recipientAddress, setRecipientAddress] = useState("");
  const [accountLast4, setAccountLast4] = useState("");
  const [letter, setLetter] = useState<string | null>(null);
  const title = strategyName || "Apply Strategy";

  const fetchStrategy = useCallback(async () => {
    setLoad({ status: "loading" });
    try {
      const res = await disputeResourcesApi.getStrategy(strategyId || "");
      setLoad(
        res.success && res.data?.strategy
          ? { status: "ready", strategy: res.data.strategy }
          : { status: "failed" },
      );
    } catch {
      setLoad({ status: "failed" });
    }
  }, [strategyId]);

  useEffect(() => {
    void fetchStrategy();
  }, [fetchStrategy]);

  if (load.status === "loading")
    return <ScreenLoading title={title} message="Loading the strategy…" />;
  if (load.status === "failed") {
    return (
      <ScreenError
        title={title}
        message={COULD_NOT_LOAD}
        onRetry={() => void fetchStrategy()}
      />
    );
  }

  const { strategy } = load;
  const { recipient, inputs, recipientAddress: addressField } = strategy.letter;
  // A letter to a company declares the address it is mailed to; one to a bureau does not.
  const toBureau = addressField === null;
  const recipientGiven = toBureau
    ? bureau !== null
    : recipientAddress.trim() !== "";
  const canWrite =
    requiredInputsGiven(inputs, values) &&
    recipientGiven &&
    isAccountLast4(accountLast4) &&
    !isGeneratingLetter;

  const writeLetter = async () => {
    const result = await generateStrategyLetter({
      strategyId: strategy.id,
      variables: givenValues(inputs, values),
      ...(toBureau && bureau
        ? { bureau }
        : { recipientAddress: recipientAddress.trim() }),
      ...(accountLast4 ? { accountNumber: accountLast4 } : {}),
    });
    if (result.written) {
      setLetter(result.letter);
      return;
    }
    alertLetterNotWritten(result, () => router.push("/settings/profile"));
  };

  if (letter) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => setLetter(null)}
            accessibilityRole="button"
            accessibilityLabel="Back"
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
          <View style={styles.section}>
            <View style={styles.letterBox}>
              <Text style={styles.letterText} selectable>
                {letter}
              </Text>
            </View>
          </View>

          {strategy.steps.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                What the strategy does next
              </Text>
              {strategy.steps.map((step) => (
                <View key={step.step} style={styles.stepItem}>
                  <View style={styles.stepNumber}>
                    <Text style={styles.stepNumberText}>{step.step}</Text>
                  </View>
                  <View style={styles.stepInfo}>
                    <Text style={styles.stepTitle}>{step.title}</Text>
                    <Text style={styles.stepDesc}>{step.description}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          <View style={{ height: 40 }} />
        </ScrollView>

        <View style={styles.footer}>
          <Text style={styles.footerNote}>
            Fynvita has not sent this letter or filed a dispute. Share it to
            send or keep a copy.
          </Text>
          <LetterActions letter={letter} />
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => router.back()}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryButtonText}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ConfirmLeaveWhileWriting writing={isGeneratingLetter} />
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
              <Ionicons
                name="time-outline"
                size={14}
                color={lightTheme.colors.textSecondary}
              />
              <Text style={styles.badgeText}>{strategy.timeline}</Text>
            </View>
          </View>
          <Text style={styles.strategyDesc}>{strategy.description}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {toBureau ? BUREAU_QUESTION : `Who it goes to: the ${recipient}`}
          </Text>
          {addressField === null ? (
            <BureauChoice
              value={bureau}
              onChange={setBureau}
              label={BUREAU_QUESTION}
              disabled={isGeneratingLetter}
            />
          ) : (
            <View>
              <Text style={styles.inputLabel}>{addressField.label}</Text>
              <TextInput
                style={[styles.input, styles.address]}
                value={recipientAddress}
                onChangeText={setRecipientAddress}
                editable={!isGeneratingLetter}
                maxLength={addressField.maxLength}
                multiline
                numberOfLines={3}
                accessibilityLabel={addressField.label}
                placeholderTextColor={lightTheme.colors.textSecondary}
              />
            </View>
          )}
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
          <AccountLast4Field
            value={accountLast4}
            onChange={setAccountLast4}
            disabled={isGeneratingLetter}
          />
        </View>

        <Text style={styles.note}>
          The letter is signed with the name in your profile, and the address
          there is its return address. Writing it uses credits.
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
              name="create-outline"
              size={20}
              color={lightTheme.colors.textInverse}
            />
          )}
          <Text style={styles.actionButtonText}>
            {isGeneratingLetter ? "Writing…" : "Write Letter"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: lightTheme.colors.background },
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
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: lightTheme.colors.background,
    borderRadius: 12,
    gap: 4,
  },
  badgeText: { fontSize: 12, color: lightTheme.colors.textSecondary },
  strategyDesc: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
    lineHeight: 20,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: lightTheme.colors.text,
    marginBottom: 6,
  },
  input: {
    backgroundColor: lightTheme.colors.background,
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    color: lightTheme.colors.text,
    borderWidth: 1,
    borderColor: lightTheme.colors.border,
  },
  address: { height: 90, textAlignVertical: "top" },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: lightTheme.colors.textSecondary,
    paddingHorizontal: 4,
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
  letterBox: {
    backgroundColor: lightTheme.colors.background,
    borderRadius: 8,
    padding: 12,
  },
  letterText: {
    fontSize: 13,
    color: lightTheme.colors.text,
    lineHeight: 20,
    fontFamily: "monospace",
  },
  stepItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: lightTheme.colors.background,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  stepNumberText: {
    color: lightTheme.colors.primary,
    fontSize: 12,
    fontWeight: "600",
  },
  stepInfo: { flex: 1 },
  stepTitle: {
    fontSize: 14,
    fontWeight: "500",
    color: lightTheme.colors.text,
    marginBottom: 2,
  },
  stepDesc: {
    fontSize: 13,
    color: lightTheme.colors.textSecondary,
    lineHeight: 18,
  },
});
