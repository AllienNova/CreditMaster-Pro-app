import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, lightTheme } from "../../src/constants/theme";
import { useDisputeStore } from "../../src/store/disputeStore";
import { ConfirmLeaveWhileWriting, alertLetterNotWritten } from "../../src/components/disputes/LetterForm";
import { creditRepairApi } from "../../src/services/api/creditRepair";
import type { DisputableItem, InquiryBureau } from "../../src/services/api/creditRepair";

const DISPUTE_TYPES = [
  { id: "late_payment", label: "Late Payment", icon: "time-outline" },
  {
    id: "collection",
    label: "Collection Account",
    icon: "alert-circle-outline",
  },
  { id: "inquiry", label: "Hard Inquiry", icon: "search-outline" },
  {
    id: "account_error",
    label: "Account Error",
    icon: "document-text-outline",
  },
  { id: "identity_theft", label: "Identity Theft", icon: "shield-outline" },
  { id: "other", label: "Other", icon: "ellipsis-horizontal-outline" },
];

const BUREAUS: { id: InquiryBureau; label: string; color: string }[] = [
  { id: "experian", label: "Experian", color: colors.bureaus.experian },
  { id: "equifax", label: "Equifax", color: colors.bureaus.equifax },
  { id: "transunion", label: "TransUnion", color: colors.bureaus.transunion },
];

// The screen's local item = the real disputable item plus a `selected` flag that
// is UI-only state (never asserted by the API).
interface DisputeItem extends DisputableItem {
  selected: boolean;
}

// Render an honest balance: a real amount as a grouped dollar figure (matching
// the sibling credit-builder screens' `$${n.toLocaleString()}` convention), and
// a null balance (an inquiry, or a tradeline with no balance column) as an em
// dash — never a fabricated $0.
function formatBalance(balance: number | null): string {
  if (balance === null) return "—";
  return `$${balance.toLocaleString()}`;
}

/** What a screen reader says for one item, in the order it is shown. */
function itemLabel(item: DisputableItem): string {
  return [
    item.accountName,
    item.status,
    item.bureau === null ? "Bureau not recorded" : null,
    item.balance === null ? "No balance recorded" : formatBalance(item.balance),
  ]
    .filter(Boolean)
    .join(". ");
}

const TOTAL_STEPS = 6;
const REVIEW_STEP = 5;
const MAX_MESSAGE_LENGTH = 2000;

// A bureau corrects only its own report: another one answers "not on our file".
// An item whose bureau was not recorded is offered to every bureau, marked.
function isOnReportOf(item: DisputableItem, bureau: string): boolean {
  return item.bureau === null || item.bureau === bureau;
}

function elsewhereNote(count: number): string {
  return count === 1
    ? "1 item on another bureau's report is not shown. A bureau can only correct its own report."
    : `${count} items on other bureaus' reports are not shown. A bureau can only correct its own report.`;
}

function bureauLabelOf(bureau: string): string {
  return BUREAUS.find((b) => b.id === bureau)?.label ?? bureau;
}

/**
 * A starting point the person edits. It goes into a letter in their name, so it
 * says only what choosing this kind of dispute already says: no records they
 * were not asked about, and no reports they may not have filed.
 */
function getTemplateMessage(disputeType: string): string {
  const templates: Record<string, string> = {
    late_payment:
      "I am disputing a late payment on my credit report. I believe it is wrong. Please investigate it and correct or remove it.",
    collection:
      "I am disputing a collection account on my credit report. I believe it is wrong. Please investigate it and correct or remove it.",
    inquiry:
      "I am disputing a hard inquiry on my credit report. I do not recognize it. Please investigate it and remove it if you cannot confirm I agreed to it.",
    account_error:
      "I am disputing account details on my credit report. I believe they are wrong. Please investigate them and correct them.",
    identity_theft:
      "I am disputing an account on my credit report that I believe was opened through identity theft. Please investigate it and remove it.",
    other:
      "I am disputing an item on my credit report that I believe is wrong or incomplete. Please investigate it and correct it.",
  };
  return templates[disputeType] ?? templates.other;
}

export default function CreateDisputeScreen() {
  const router = useRouter();
  const { generateAILetter, isGeneratingLetter, createDispute, isCreating } =
    useDisputeStore();

  const [step, setStep] = useState(1);
  const [selectedBureau, setSelectedBureau] = useState<InquiryBureau | "">("");
  const [disputeType, setDisputeType] = useState("");
  const [items, setItems] = useState<DisputeItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [disputeMessage, setDisputeMessage] = useState("");
  // The AI's letter, apart from the reason it was written from, and keyed to
  // the dispute it was written for.
  const [aiLetter, setAiLetter] = useState<{ writtenFor: string; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A second tap can reach the handler before the disabled Save does: the
  // press handler is reconfigured after the render (usePressability's effect).
  const saveInFlight = useRef(false);

  // Fetch the user's real disputable items on mount. `selected` is added locally
  // as UI state — the API never asserts a selection. The former MOCK_CREDIT_ITEMS
  // array is gone; only real items ever render.
  const loadItems = useCallback(async () => {
    setItemsLoading(true);
    const res = await creditRepairApi.getDisputableItems();
    if (res.success && res.data) {
      setItems(res.data.items.map((it) => ({ ...it, selected: false })));
      setItemsError(null);
    } else {
      setItemsError(
        res.error?.message ?? "Unable to load your disputable items.",
      );
    }
    setItemsLoading(false);
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  // Only offered items count as selected, so a pick made for one bureau never
  // goes into a dispute with a bureau that does not report it.
  const offeredItems = items.filter((i) => isOnReportOf(i, selectedBureau));
  const selectedItems = offeredItems.filter((i) => i.selected);

  // A letter is addressed to one bureau about these items: once the dispute is
  // about anything else it is not this dispute's letter. JSON, not a joined
  // string, so no two item lists read the same.
  const disputeKey = JSON.stringify([selectedBureau, disputeType, selectedItems.map((i) => i.id)]);
  const letter = aiLetter?.writtenFor === disputeKey ? aiLetter.text : null;
  // A letter the user emptied is no letter: the dispute is saved with their reason.
  const letterToSave = letter?.trim() ? letter : null;

  const toggleItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, selected: !item.selected } : item,
      ),
    );
  };

  const toggleSelectAll = () => {
    const allSelected = offeredItems.every((i) => i.selected);
    setItems((prev) =>
      prev.map((item) =>
        isOnReportOf(item, selectedBureau)
          ? { ...item, selected: !allSelected }
          : item,
      ),
    );
  };

  const handleNext = () => {
    if (step === 1 && !selectedBureau) {
      Alert.alert("Required", "Please select a credit bureau");
      return;
    }
    if (step === 2 && !disputeType) {
      Alert.alert("Required", "Please select a dispute type");
      return;
    }
    if (step === 3 && selectedItems.length === 0) {
      Alert.alert("Required", "Please select at least one item to dispute");
      return;
    }
    if (step === 4 && !disputeMessage.trim()) {
      Alert.alert("Required", "Please enter a dispute message");
      return;
    }

    if (step === 2 && !disputeMessage) {
      setDisputeMessage(getTemplateMessage(disputeType));
    }

    // The review's button saves. It used to advance to the completion step and
    // never call handleSubmit, so no dispute was ever saved.
    if (step === REVIEW_STEP) {
      void handleSubmit();
      return;
    }
    setStep(step + 1);
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
  };

  const goToStep = (targetStep: number) => {
    if (targetStep >= 1 && targetStep <= TOTAL_STEPS) {
      setStep(targetStep);
    }
  };

  // The letter is written from the reason the user gave, never from a letter
  // already written: that carries the name and address the model never gets
  // (ADR-0019).
  const handleAIImprove = async (bureau: InquiryBureau) => {
    const reason = disputeMessage.trim();
    if (!reason) {
      Alert.alert("Required", "Write why you are disputing this, then try again.");
      return;
    }
    const writtenFor = disputeKey;
    const result = await generateAILetter({
      bureau,
      itemType: DISPUTE_TYPES.find((t) => t.id === disputeType)?.label ?? disputeType,
      itemDescription: selectedItems.map((i) => i.accountName).join(", "),
      reason,
    });
    if (result.written) {
      setAiLetter({ writtenFor, text: result.letter });
      return;
    }
    alertLetterNotWritten(result, () => router.push("/settings/profile"));
  };

  const handleSubmit = async () => {
    if (saveInFlight.current) return;
    saveInFlight.current = true;
    setIsSubmitting(true);
    try {
      const dispute = await createDispute({
        bureau: selectedBureau as "experian" | "equifax" | "transunion",
        // POST /api/disputes creates a draft; nothing is sent to the bureau.
        status: "draft",
        itemType: disputeType,
        creditorName: selectedItems.map((i) => i.accountName).join(", "),
        disputeReason: disputeMessage,
        letterContent: letterToSave ?? disputeMessage,
      });
      if (dispute) {
        setStep(TOTAL_STEPS);
      } else {
        Alert.alert(
          "Dispute not saved",
          "We couldn't save your dispute. Check your connection and try again.",
        );
      }
    } finally {
      saveInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  const renderStep1Bureau = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle} accessibilityRole="header">Select Credit Bureau</Text>
      <Text style={styles.stepDescription}>
        Choose which bureau to send your dispute to
      </Text>
      {BUREAUS.map((bureau) => (
        <TouchableOpacity
          key={bureau.id}
          style={[
            styles.optionCard,
            selectedBureau === bureau.id && { borderColor: bureau.color },
          ]}
          onPress={() => setSelectedBureau(bureau.id)}
          accessibilityRole="radio"
          accessibilityLabel={bureau.label}
          accessibilityState={{ checked: selectedBureau === bureau.id }}
        >
          <View style={[styles.bureauDot, { backgroundColor: bureau.color }]} />
          <Text style={styles.optionLabel}>{bureau.label}</Text>
          {selectedBureau === bureau.id && (
            <Ionicons name="checkmark-circle" size={24} color={bureau.color} />
          )}
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderStep2Type = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle} accessibilityRole="header">What type of dispute?</Text>
      <Text style={styles.stepDescription}>
        Select the type of item you want to dispute
      </Text>
      {DISPUTE_TYPES.map((type) => (
        <TouchableOpacity
          key={type.id}
          style={[
            styles.optionCard,
            disputeType === type.id && styles.optionCardSelected,
          ]}
          onPress={() => setDisputeType(type.id)}
          accessibilityRole="radio"
          accessibilityLabel={type.label}
          accessibilityState={{ checked: disputeType === type.id }}
        >
          <Ionicons
            name={type.icon as keyof typeof Ionicons.glyphMap}
            size={24}
            color={
              disputeType === type.id
                ? lightTheme.colors.primary
                : lightTheme.colors.textSecondary
            }
          />
          <Text
            style={[
              styles.optionLabel,
              disputeType === type.id && styles.optionLabelSelected,
            ]}
          >
            {type.label}
          </Text>
          {disputeType === type.id && (
            <Ionicons
              name="checkmark-circle"
              size={24}
              color={lightTheme.colors.primary}
            />
          )}
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderStep3Items = () => {
    if (itemsLoading) {
      return (
        <View style={styles.stepContent}>
          <Text style={styles.stepTitle} accessibilityRole="header">Select Items to Dispute</Text>
          <View style={styles.itemsStateBox} testID="dispute-items-loading">
            <ActivityIndicator size="large" color={lightTheme.colors.primary} />
            <Text style={styles.itemsStateText}>
              Loading your disputable items...
            </Text>
          </View>
        </View>
      );
    }

    if (itemsError) {
      return (
        <View style={styles.stepContent}>
          <Text style={styles.stepTitle} accessibilityRole="header">Select Items to Dispute</Text>
          <View style={styles.itemsStateBox} testID="dispute-items-error">
            <Ionicons
              name="cloud-offline-outline"
              size={40}
              color={lightTheme.colors.textSecondary}
            />
            <Text style={styles.itemsStateText}>{itemsError}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={loadItems}
              accessibilityRole="button"
            >
              <Text style={styles.retryButtonText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    if (items.length === 0) {
      return (
        <View style={styles.stepContent}>
          <Text style={styles.stepTitle} accessibilityRole="header">Select Items to Dispute</Text>
          <View style={styles.itemsStateBox} testID="dispute-items-empty">
            <Ionicons
              name="checkmark-done-circle-outline"
              size={40}
              color={lightTheme.colors.textSecondary}
            />
            <Text style={styles.itemsStateTitle}>
              Nothing to dispute right now
            </Text>
            <Text style={styles.itemsStateText}>
              When your credit report has items you can dispute, they will show up
              here to select.
            </Text>
          </View>
        </View>
      );
    }

    const bureauLabel = bureauLabelOf(selectedBureau);
    const hiddenCount = items.length - offeredItems.length;

    if (offeredItems.length === 0) {
      return (
        <View style={styles.stepContent}>
          <Text style={styles.stepTitle} accessibilityRole="header">Select Items to Dispute</Text>
          <View style={styles.itemsStateBox} testID="dispute-items-elsewhere">
            <Text style={styles.itemsStateTitle}>
              {`Nothing on your ${bureauLabel} report to dispute`}
            </Text>
            <Text style={styles.itemsStateText}>{elsewhereNote(hiddenCount)}</Text>
          </View>
        </View>
      );
    }

    const allSelected = offeredItems.every((i) => i.selected);

    return (
      <View style={styles.stepContent}>
        <Text style={styles.stepTitle} accessibilityRole="header">Select Items to Dispute</Text>
        <Text style={styles.stepDescription}>
          {`Choose which items from your ${bureauLabel} report to include`}
        </Text>

        <TouchableOpacity
          style={[styles.selectAllRow]}
          onPress={toggleSelectAll}
          accessibilityRole="checkbox"
          accessibilityLabel="Select every item"
          accessibilityState={{ checked: allSelected }}
        >
          <Ionicons
            name={allSelected ? "checkbox" : "square-outline"}
            size={24}
            color={
              allSelected
                ? lightTheme.colors.primary
                : lightTheme.colors.textSecondary
            }
          />
          <Text style={styles.selectAllText}>
            {allSelected ? "Deselect All" : "Select All"}
          </Text>
          <Text style={styles.selectedCount}>
            {selectedItems.length} of {offeredItems.length} selected
          </Text>
        </TouchableOpacity>

        {offeredItems.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[
              styles.itemCard,
              item.selected && styles.itemCardSelected,
            ]}
            onPress={() => toggleItem(item.id)}
            accessibilityRole="checkbox"
            accessibilityLabel={itemLabel(item)}
            accessibilityState={{ checked: item.selected }}
          >
            <View style={styles.itemCheckbox}>
              <Ionicons
                name={item.selected ? "checkbox" : "square-outline"}
                size={24}
                color={
                  item.selected
                    ? lightTheme.colors.primary
                    : lightTheme.colors.textSecondary
                }
              />
            </View>
            <View style={styles.itemInfo}>
              <Text style={styles.itemName}>{item.accountName}</Text>
              <Text style={styles.itemStatus}>{item.status}</Text>
              {item.bureau === null && (
                <Text style={styles.itemBureauUnknown}>Bureau not recorded</Text>
              )}
            </View>
            <Text style={styles.itemBalance}>{formatBalance(item.balance)}</Text>
          </TouchableOpacity>
        ))}

        {offeredItems.some((i) => i.bureau === null) && (
          <Text style={styles.itemsNote}>
            {`For an item marked Bureau not recorded, check that your ${bureauLabel} report shows it before you dispute it.`}
          </Text>
        )}
        {hiddenCount > 0 && (
          <Text style={styles.itemsNote}>{elsewhereNote(hiddenCount)}</Text>
        )}
      </View>
    );
  };

  const renderStep4Message = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle} accessibilityRole="header">Customize Your Message</Text>
      <Text style={styles.stepDescription}>
        Say why you are disputing. Save it as your letter, or have AI write the
        letter from it.
      </Text>

      {selectedBureau && (
        <TouchableOpacity
          style={[
            styles.aiButton,
            isGeneratingLetter && styles.buttonDisabled,
          ]}
          onPress={() => void handleAIImprove(selectedBureau)}
          disabled={isGeneratingLetter}
          accessibilityRole="button"
          accessibilityState={{
            disabled: isGeneratingLetter,
            busy: isGeneratingLetter,
          }}
        >
          {isGeneratingLetter ? (
            <ActivityIndicator size="small" color={lightTheme.colors.primary} />
          ) : (
            <Ionicons
              name="sparkles"
              size={20}
              color={lightTheme.colors.primary}
            />
          )}
          <Text style={styles.aiButtonText}>
            {isGeneratingLetter ? "Generating..." : "Use AI to improve"}
          </Text>
        </TouchableOpacity>
      )}

      <TextInput
        style={styles.messageInput}
        value={disputeMessage}
        onChangeText={(text) => {
          if (text.length <= MAX_MESSAGE_LENGTH) {
            setDisputeMessage(text);
          }
        }}
        placeholder="Write your dispute message..."
        multiline
        textAlignVertical="top"
        accessibilityLabel="Why you are disputing"
      />
      <Text style={styles.charCount}>
        {disputeMessage.length}/{MAX_MESSAGE_LENGTH}
      </Text>

      {letter !== null && (
        <View style={styles.aiLetter}>
          <Text style={styles.aiLetterTitle}>Your letter, written with AI</Text>
          <Text style={styles.itemsNote}>
            It is signed with the name in your profile, and the address there is
            its return address. Fynvita has not sent it.
          </Text>
          <TextInput
            style={[styles.messageInput, styles.aiLetterInput]}
            value={letter}
            onChangeText={(text) => setAiLetter({ writtenFor: disputeKey, text })}
            multiline
            textAlignVertical="top"
            accessibilityLabel="Your letter, written with AI"
          />
        </View>
      )}
    </View>
  );

  const renderStep5Review = () => {
    const bureauLabel = bureauLabelOf(selectedBureau);
    const typeLabel =
      DISPUTE_TYPES.find((t) => t.id === disputeType)?.label ?? disputeType;

    return (
      <View style={styles.stepContent}>
        <Text style={styles.stepTitle} accessibilityRole="header">Review Your Dispute</Text>
        <Text style={styles.stepDescription}>
          Confirm the details before saving
        </Text>

        <View style={styles.reviewCard}>
          <View style={styles.reviewRow}>
            <Text style={styles.reviewLabel}>Bureau</Text>
            <View style={styles.reviewValueRow}>
              <Text style={styles.reviewValue}>{bureauLabel}</Text>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => goToStep(1)}
                accessibilityRole="button"
                accessibilityLabel="Edit bureau"
              >
                <Text style={styles.editLink}>Edit</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.reviewDivider} />

          <View style={styles.reviewRow}>
            <Text style={styles.reviewLabel}>Dispute Type</Text>
            <View style={styles.reviewValueRow}>
              <Text style={styles.reviewValue}>{typeLabel}</Text>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => goToStep(2)}
                accessibilityRole="button"
                accessibilityLabel="Edit dispute type"
              >
                <Text style={styles.editLink}>Edit</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.reviewDivider} />

          <View style={styles.reviewRow}>
            <Text style={styles.reviewLabel}>Items to Dispute</Text>
            <View style={styles.reviewValueRow}>
              <Text style={styles.reviewValue}>
                {selectedItems.length} item{selectedItems.length !== 1 ? "s" : ""}
              </Text>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => goToStep(3)}
                accessibilityRole="button"
                accessibilityLabel="Edit items"
              >
                <Text style={styles.editLink}>Edit</Text>
              </TouchableOpacity>
            </View>
          </View>

          {selectedItems.map((item) => (
            <Text key={item.id} style={styles.reviewItemDetail}>
              {item.accountName} - {item.status}
            </Text>
          ))}

          <View style={styles.reviewDivider} />

          <View style={styles.reviewRow}>
            <Text style={styles.reviewLabel}>Message</Text>
            <TouchableOpacity
              style={styles.editButton}
              onPress={() => goToStep(4)}
              accessibilityRole="button"
              accessibilityLabel="Edit message"
            >
              <Text style={styles.editLink}>Edit</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.reviewMessagePreview} numberOfLines={4}>
            {disputeMessage}
          </Text>

          {letterToSave !== null && (
            <>
              <View style={styles.reviewDivider} />
              <View style={styles.reviewRow}>
                <Text style={styles.reviewLabel}>Letter, written with AI</Text>
                <TouchableOpacity
              style={styles.editButton}
              onPress={() => goToStep(4)}
              accessibilityRole="button"
              accessibilityLabel="Edit letter"
            >
                  <Text style={styles.editLink}>Edit</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.reviewMessagePreview} numberOfLines={4}>
                {letterToSave}
              </Text>
            </>
          )}
        </View>
      </View>
    );
  };

  const renderStep6Complete = () => (
    <View style={styles.stepContent}>
      <View style={styles.completeContainer}>
        <View style={styles.completeIcon}>
          <Ionicons
            name="checkmark-circle"
            size={80}
            color={lightTheme.colors.success}
          />
        </View>
        <Text style={styles.completeTitle} accessibilityRole="header">Dispute saved</Text>
        <Text style={styles.completeDescription}>
          {`Your dispute is saved as a draft. Fynvita has not sent it to ${bureauLabelOf(selectedBureau)}.`}
        </Text>
        <TouchableOpacity
          style={styles.completeButton}
          onPress={() => router.back()}
          accessibilityRole="button"
        >
          <Text style={styles.completeButtonText}>Done</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const isLastStep = step === REVIEW_STEP;
  const submitting = isSubmitting || isCreating;

  return (
    <View style={styles.container}>
      <ConfirmLeaveWhileWriting writing={isGeneratingLetter} />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.closeButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={28} color={lightTheme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">New Dispute</Text>
        <Text style={styles.stepIndicator}>
          {step <= 5 ? `${step} of 5` : ""}
        </Text>
      </View>

      {step <= 5 && (
        <View style={styles.progressBar}>
          {Array.from({ length: 5 }, (_, i) => i + 1).map((s) => (
            <View
              key={s}
              style={[
                styles.progressStep,
                s <= step && styles.progressStepActive,
              ]}
            />
          ))}
        </View>
      )}

      <ScrollView style={styles.content} keyboardShouldPersistTaps="handled">
        {step === 1 && renderStep1Bureau()}
        {step === 2 && renderStep2Type()}
        {step === 3 && renderStep3Items()}
        {step === 4 && renderStep4Message()}
        {step === 5 && renderStep5Review()}
        {step === 6 && renderStep6Complete()}
      </ScrollView>

      {step <= 5 && (
        <View style={styles.footer}>
          {step > 1 && (
            <TouchableOpacity
              style={styles.backButton}
              onPress={handleBack}
              accessibilityRole="button"
            >
              <Text style={styles.backButtonText}>Back</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.nextButton, submitting && styles.buttonDisabled]}
            onPress={handleNext}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityState={{ disabled: submitting, busy: submitting }}
          >
            <Text style={styles.nextButtonText}>
              {isLastStep
                ? submitting
                  ? "Saving..."
                  : "Save Dispute"
                : "Next"}
            </Text>
          </TouchableOpacity>
        </View>
      )}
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
  },
  stepIndicator: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
    minWidth: 28,
    textAlign: "right",
  },
  progressBar: { flexDirection: "row", padding: 16, gap: 8 },
  progressStep: {
    flex: 1,
    height: 4,
    backgroundColor: lightTheme.colors.border,
    borderRadius: 2,
  },
  progressStepActive: { backgroundColor: lightTheme.colors.primary },
  content: { flex: 1 },
  stepContent: { padding: 16 },
  stepTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: lightTheme.colors.text,
    marginBottom: 8,
  },
  stepDescription: {
    fontSize: 16,
    color: lightTheme.colors.textSecondary,
    marginBottom: 24,
  },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: "transparent",
    gap: 12,
  },
  optionCardSelected: { borderColor: lightTheme.colors.primary },
  optionLabel: { flex: 1, fontSize: 16, color: lightTheme.colors.text },
  optionLabelSelected: { color: lightTheme.colors.primary, fontWeight: "600" },
  bureauDot: { width: 12, height: 12, borderRadius: 6 },

  // Step 3 - Item Selection
  selectAllRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 4,
    marginBottom: 8,
    gap: 8,
  },
  selectAllText: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    color: lightTheme.colors.text,
  },
  selectedCount: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
  },
  itemCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 2,
    borderColor: "transparent",
  },
  itemCardSelected: { borderColor: lightTheme.colors.primary },
  itemCheckbox: { marginRight: 12 },
  itemInfo: { flex: 1 },
  itemName: {
    fontSize: 16,
    fontWeight: "600",
    color: lightTheme.colors.text,
  },
  itemStatus: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
    marginTop: 2,
  },
  itemBureauUnknown: {
    fontSize: 12,
    fontWeight: "600",
    color: lightTheme.colors.textSecondary,
    marginTop: 4,
  },
  itemsNote: {
    fontSize: 13,
    lineHeight: 18,
    color: lightTheme.colors.textSecondary,
    marginTop: 12,
  },
  itemBalance: {
    fontSize: 16,
    fontWeight: "600",
    color: lightTheme.colors.text,
  },
  itemsStateBox: {
    alignItems: "center",
    paddingVertical: 40,
    paddingHorizontal: 8,
  },
  itemsStateTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: lightTheme.colors.text,
    marginTop: 12,
  },
  itemsStateText: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
    textAlign: "center",
    marginTop: 8,
  },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 20,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 20,
    backgroundColor: lightTheme.colors.primary,
  },
  retryButtonText: { color: lightTheme.colors.textInverse, fontWeight: "600", fontSize: 14 },

  // Step 4 - Message Customization
  aiButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: lightTheme.colors.primary,
    marginBottom: 16,
    gap: 8,
  },
  aiButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: lightTheme.colors.primary,
  },
  messageInput: {
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    lineHeight: 24,
    minHeight: 200,
    borderWidth: 1,
    borderColor: lightTheme.colors.border,
    color: lightTheme.colors.text,
  },
  charCount: {
    fontSize: 12,
    color: lightTheme.colors.textSecondary,
    textAlign: "right",
    marginTop: 8,
  },
  aiLetter: { marginTop: 24 },
  aiLetterTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: lightTheme.colors.text,
  },
  aiLetterInput: { marginTop: 12 },

  // Step 5 - Review
  reviewCard: {
    backgroundColor: lightTheme.colors.surface,
    borderRadius: 12,
    padding: 16,
  },
  reviewRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 4,
  },
  reviewValueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  reviewLabel: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
  },
  reviewValue: {
    fontSize: 16,
    color: lightTheme.colors.text,
    fontWeight: "500",
  },
  editButton: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "flex-end" },
  closeButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  editLink: {
    fontSize: 14,
    fontWeight: "600",
    color: lightTheme.colors.primary,
  },
  reviewDivider: {
    height: 1,
    backgroundColor: lightTheme.colors.border,
    marginVertical: 12,
  },
  reviewItemDetail: {
    fontSize: 14,
    color: lightTheme.colors.textSecondary,
    paddingLeft: 8,
    paddingVertical: 2,
  },
  reviewMessagePreview: {
    fontSize: 14,
    color: lightTheme.colors.text,
    lineHeight: 20,
    marginTop: 8,
  },

  // Step 6 - Complete
  completeContainer: {
    alignItems: "center",
    paddingVertical: 48,
  },
  completeIcon: {
    marginBottom: 24,
  },
  completeTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: lightTheme.colors.text,
    marginBottom: 12,
  },
  completeDescription: {
    fontSize: 16,
    color: lightTheme.colors.textSecondary,
    textAlign: "center",
    lineHeight: 24,
    paddingHorizontal: 16,
    marginBottom: 32,
  },
  completeButton: {
    paddingHorizontal: 48,
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: lightTheme.colors.primary,
  },
  completeButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: lightTheme.colors.textInverse,
  },

  // Footer
  footer: {
    flexDirection: "row",
    padding: 16,
    gap: 12,
    backgroundColor: lightTheme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: lightTheme.colors.border,
  },
  backButton: {
    flex: 1,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: lightTheme.colors.border,
    alignItems: "center",
  },
  backButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: lightTheme.colors.text,
  },
  nextButton: {
    flex: 2,
    padding: 16,
    borderRadius: 12,
    backgroundColor: lightTheme.colors.primary,
    alignItems: "center",
  },
  nextButtonText: { fontSize: 16, fontWeight: "600", color: lightTheme.colors.textInverse },
  buttonDisabled: { opacity: 0.6 },
});
