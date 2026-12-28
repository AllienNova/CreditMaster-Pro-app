"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bureau } from "@/lib/disputes/dispute-service";
import { useAuth } from "@/hooks/useAuth";
import { AI_LETTER_LIMITS } from "@/lib/disputes/ai-letter-limits";
import { requestAiLetter } from "@/lib/disputes/ai-letter-client";
import ReportItemPicker, {
  isOnReportOf,
  prefillFor,
  useReportItems,
  type ReportItem,
  type ReportItems,
} from "./ReportItemPicker";

interface FormData {
  bureau: Bureau | "";
  itemType: string;
  itemDescription: string;
  reason: string;
  letterContent: string;
  /** Printed on the letter as "account ending in"; never sent to the model. */
  accountLast4: string;
}

interface Failure {
  message: string;
  /** The letter cannot be signed until the profile has a name and address. */
  needsProfile: boolean;
}

/** POST /api/disputes answers `{ success, data: dispute }` or `{ success: false, error }`. */
interface DisputeAnswer {
  data?: { id?: unknown } | null;
  error?: unknown;
}

type Filing = { filed: true; id: string } | { filed: false; error: string | null };

async function postDispute(form: FormData): Promise<Filing> {
  try {
    const response = await fetch("/api/disputes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bureau: form.bureau,
        itemType: form.itemType,
        itemDescription: form.itemDescription,
        reason: form.reason,
        letterContent: form.letterContent,
      }),
    });
    const body = (await response.json()) as DisputeAnswer;
    const id = body.data?.id;
    if (response.ok && typeof id === "string") return { filed: true, id };
    return { filed: false, error: typeof body.error === "string" ? body.error : null };
  } catch {
    // No answer, or one that is not the route's JSON.
    return { filed: false, error: null };
  }
}

/** What a letter is written from: it is this dispute's letter only while these hold. */
function letterSource(form: FormData): string {
  return JSON.stringify([form.bureau, form.itemType, form.itemDescription, form.reason, form.accountLast4]);
}

export default function CreateDisputeForm() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { reportItems, retry: retryReportItems } = useReportItems(user?.id);
  const [pickedItem, setPickedItem] = useState<ReportItem | null>(null);
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<FormData>({
    bureau: "",
    itemType: "",
    itemDescription: "",
    reason: "",
    letterContent: "",
    accountLast4: "",
  });
  const [letterWrittenFor, setLetterWrittenFor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  // Counts failures, so the same message twice is a new alert, announced again.
  const [failures, setFailures] = useState(0);
  const fail = (message: string, needsProfile = false) => {
    setError({ message, needsProfile });
    setFailures((count) => count + 1);
  };
  // The letter written for what the form says now. Changing what it was
  // written from leaves no letter, rather than one about another dispute.
  const currentLetter =
    letterWrittenFor === letterSource(formData) ? formData.letterContent : "";

  const totalSteps = 5;

  const updateFormData = <K extends keyof FormData>(
    field: K,
    value: FormData[K],
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // A bureau corrects only its own report, so moving the dispute to a bureau
  // that does not report the picked item drops the item and what it filled in.
  const chooseBureau = (bureau: Bureau) => {
    if (pickedItem && !isOnReportOf(pickedItem, bureau)) {
      setPickedItem(null);
      setFormData((prev) => ({ ...prev, bureau, itemType: "", itemDescription: "" }));
      return;
    }
    updateFormData("bureau", bureau);
  };

  const pickReportItem = (item: ReportItem) => {
    const prefill = prefillFor(item);
    setPickedItem(item);
    setFormData((prev) => ({
      ...prev,
      itemType: prefill.itemType ?? prev.itemType,
      itemDescription: prefill.itemDescription,
    }));
  };

  const nextStep = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(prev + 1, totalSteps));
      setError(null);
    }
  };

  const prevStep = () => {
    setCurrentStep((prev) => Math.max(prev - 1, 1));
    setError(null);
  };

  const validateStep = (step: number): boolean => {
    switch (step) {
      case 1:
        if (!formData.bureau) {
          fail("Please select a bureau");
          return false;
        }
        return true;
      case 2:
        if (!formData.itemType.trim()) {
          fail("Please enter the item type");
          return false;
        }
        if (!formData.itemDescription.trim()) {
          fail("Please enter the item description");
          return false;
        }
        return true;
      case 3:
        if (!formData.reason.trim()) {
          fail("Please enter the dispute reason");
          return false;
        }
        return true;
      case 4:
        if (formData.accountLast4 && !/^\d{4}$/.test(formData.accountLast4)) {
          fail("Enter the last four digits of the account number");
          return false;
        }
        return true;
      default:
        return true;
    }
  };

  // The letter is signed from the profile; the model writes its body (ADR-0019).
  const generateLetter = async (bureau: Bureau) => {
    if (!validateStep(4)) return;
    setLoading(true);
    setError(null);
    const writtenFor = letterSource(formData);
    const answer = await requestAiLetter({
      bureau,
      itemType: formData.itemType,
      itemDescription: formData.itemDescription,
      reason: formData.reason,
      accountLast4: formData.accountLast4,
    });
    setLoading(false);
    if (!answer.written) {
      fail(answer.message, answer.needsProfile);
      return;
    }
    updateFormData("letterContent", answer.letter);
    setLetterWrittenFor(writtenFor);
    setCurrentStep(5);
  };

  const fileDispute = async (failure: string) => {
    setLoading(true);
    setError(null);
    const filing = await postDispute({ ...formData, letterContent: currentLetter });
    if (filing.filed) {
      // Stays busy while the page leaves: a second click would file a second dispute.
      router.push(`/disputes/${filing.id}`);
      return;
    }
    fail(filing.error ?? failure);
    setLoading(false);
  };

  // The route refuses a dispute without a reason, as does `disputes.reason NOT NULL`.
  const saveDraft = () => {
    if (validateStep(3)) void fileDispute("We couldn't save the draft. Try again.");
  };

  const submitDispute = () => {
    void fileDispute("We couldn't create the dispute. Try again.");
  };

  if (authLoading) {
    return <div className="text-center py-12">Loading...</div>;
  }

  if (!user) {
    return (
      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-yellow-700">
        Please log in to create a dispute.
      </div>
    );
  }

  const { bureau } = formData;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg shadow">
      {/* Progress Bar */}
      <div className="px-8 pt-8 pb-4">
        <div className="flex items-center justify-between mb-2">
          {[1, 2, 3, 4, 5].map((step) => (
            <div key={step} className="flex items-center flex-1">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold ${
                  step <= currentStep
                    ? "bg-emerald-600 text-white"
                    : "bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-300"
                }`}
              >
                {step}
              </div>
              {step < 5 && (
                <div
                  className={`flex-1 h-1 mx-2 ${
                    step < currentStep
                      ? "bg-blue-600"
                      : "bg-gray-200 dark:bg-slate-700"
                  }`}
                />
              )}
            </div>
          ))}
        </div>
        <div className="flex justify-between text-xs text-gray-600 dark:text-slate-300 mt-2">
          <span>Bureau</span>
          <span>Item Info</span>
          <span>Reason</span>
          <span>Generate</span>
          <span>Review</span>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div
          key={failures}
          role="alert"
          className="mx-8 mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700"
        >
          {error.message}
          {error.needsProfile && (
            <>
              {" "}
              <Link href="/settings/profile" className="font-medium underline">
                Open Settings → Profile
              </Link>
            </>
          )}
        </div>
      )}

      {/* Rendered at every step, so the letter's arrival is announced. */}
      <p role="status" className="mx-8 text-sm text-gray-600 dark:text-slate-300">
        {currentStep === 5 && currentLetter.trim()
          ? "Your letter is written. Read it before you create the dispute."
          : ""}
      </p>

      {/* Form Steps */}
      <div className="px-8 pb-8">
        {currentStep === 1 && (
          <Step1Bureau bureau={formData.bureau} onChange={chooseBureau} />
        )}
        {currentStep === 2 && formData.bureau && (
          <Step2ItemInfo
            bureau={formData.bureau}
            reportItems={reportItems}
            pickedItemId={pickedItem?.id ?? null}
            onPick={pickReportItem}
            onRetry={retryReportItems}
            itemType={formData.itemType}
            itemDescription={formData.itemDescription}
            onChangeType={(value) => updateFormData("itemType", value)}
            onChangeDescription={(value) =>
              updateFormData("itemDescription", value)
            }
          />
        )}
        {currentStep === 3 && (
          <Step3Reason
            reason={formData.reason}
            onChange={(value) => updateFormData("reason", value)}
          />
        )}
        {currentStep === 4 && bureau && (
          <Step4Letter
            accountLast4={formData.accountLast4}
            onChangeAccountLast4={(value) => updateFormData("accountLast4", value)}
            loading={loading}
            onGenerate={() => void generateLetter(bureau)}
          />
        )}
        {currentStep === 5 && (
          <Step5Review
            formData={formData}
            letterContent={currentLetter}
            onEdit={(value) => updateFormData("letterContent", value)}
          />
        )}
      </div>

      {/* Navigation Buttons */}
      <div className="px-8 py-6 bg-gray-50 dark:bg-slate-900 border-t border-gray-200 dark:border-slate-700 flex justify-between">
        <div>
          {currentStep > 1 && (
            <button
              onClick={prevStep}
              disabled={loading}
              className="px-6 py-2 border border-gray-300 dark:border-slate-600 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 dark:bg-slate-800 transition-colors disabled:opacity-50"
            >
              Back
            </button>
          )}
        </div>
        <div className="flex gap-3">
          {currentStep < 5 && currentStep > 2 && (
            <button
              onClick={saveDraft}
              disabled={loading}
              className="px-6 py-2 border border-gray-300 dark:border-slate-600 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 dark:bg-slate-800 transition-colors disabled:opacity-50"
            >
              Save Draft
            </button>
          )}
          {currentStep < 4 && (
            <button
              onClick={nextStep}
              disabled={loading}
              className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
            >
              Next
            </button>
          )}
          {currentStep === 5 && (
            <button
              onClick={submitDispute}
              disabled={loading}
              className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
            >
              {loading ? "Creating..." : "Create Dispute"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Step 1: Bureau Selection
function Step1Bureau({
  bureau,
  onChange,
}: {
  bureau: Bureau | "";
  onChange: (value: Bureau) => void;
}) {
  const bureaus: {
    value: Bureau;
    name: string;
    color: string;
    description: string;
  }[] = [
    {
      value: "experian",
      name: "Experian",
      color: "border-red-500 hover:bg-red-50",
      description: "One of the three major credit bureaus",
    },
    {
      value: "equifax",
      name: "Equifax",
      color: "border-emerald-500 hover:bg-emerald-50",
      description: "One of the three major credit bureaus",
    },
    {
      value: "transunion",
      name: "TransUnion",
      color: "border-green-500 hover:bg-green-50",
      description: "One of the three major credit bureaus",
    },
  ];

  return (
    <div className="py-6">
      <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">
        Select Credit Bureau
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-6">
        Choose which bureau you want to dispute with
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {bureaus.map((b) => (
          <button
            key={b.value}
            onClick={() => onChange(b.value)}
            className={`p-6 border-2 rounded-lg text-left transition-all ${
              bureau === b.value
                ? `${b.color} border-opacity-100 bg-opacity-10`
                : "border-gray-200 hover:border-gray-300 dark:border-slate-600"
            }`}
          >
            <h3 className="text-xl font-semibold mb-2">{b.name}</h3>
            <p className="text-sm text-gray-600 dark:text-slate-300">
              {b.description}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

// Step 2: Item Information
function Step2ItemInfo({
  bureau,
  reportItems,
  pickedItemId,
  onPick,
  onRetry,
  itemType,
  itemDescription,
  onChangeType,
  onChangeDescription,
}: {
  bureau: Bureau;
  reportItems: ReportItems;
  pickedItemId: string | null;
  onPick: (item: ReportItem) => void;
  onRetry: () => void;
  itemType: string;
  itemDescription: string;
  onChangeType: (value: string) => void;
  onChangeDescription: (value: string) => void;
}) {
  const itemTypes = [
    "Credit Card",
    "Auto Loan",
    "Mortgage",
    "Student Loan",
    "Personal Loan",
    "Collection Account",
    "Hard Inquiry",
    "Public Record",
    "Personal Information",
    "Other",
  ];

  return (
    <div className="py-6">
      <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">
        Item Information
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-6">
        Pick the item on your report that you are disputing, or describe it
        yourself.
      </p>

      <ReportItemPicker
        bureau={bureau}
        reportItems={reportItems}
        pickedItemId={pickedItemId}
        onPick={onPick}
        onRetry={onRetry}
      />

      <div className="space-y-6">
        <div>
          <label
            htmlFor="dispute-item-type"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Item Type
          </label>
          <select
            id="dispute-item-type"
            value={itemType}
            onChange={(e) => onChangeType(e.target.value)}
            className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="">Select item type...</option>
            {itemTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="dispute-item-description"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Item Description
          </label>
          <textarea
            id="dispute-item-description"
            aria-describedby="dispute-item-description-help"
            value={itemDescription}
            onChange={(e) => onChangeDescription(e.target.value)}
            rows={4}
            maxLength={AI_LETTER_LIMITS.itemDescription}
            placeholder="e.g. Chase credit card, reported 30 days late in March 2024"
            className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
          <p
            id="dispute-item-description-help"
            className="mt-2 text-sm text-gray-500 dark:text-slate-400"
          >
            Leave out account numbers: you can add the last four digits when
            you write the letter.
          </p>
        </div>
      </div>
    </div>
  );
}

// Step 3: Dispute Reason
function Step3Reason({
  reason,
  onChange,
}: {
  reason: string;
  onChange: (value: string) => void;
}) {
  const commonReasons = [
    "Not my account",
    "Incorrect balance",
    "Incorrect payment history",
    "Account closed but showing as open",
    "Duplicate account",
    "Fraudulent account",
    "Paid in full but showing balance",
    "Identity theft",
    "Incorrect personal information",
    "Other",
  ];

  return (
    <div className="py-6">
      <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">
        Dispute Reason
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-6">
        Explain why you are disputing this item
      </p>

      <div className="space-y-6">
        <div>
          <label
            htmlFor="dispute-common-reason"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Common Reasons (Optional)
          </label>
          <select
            id="dispute-common-reason"
            onChange={(e) => {
              if (e.target.value) {
                onChange(e.target.value);
              }
            }}
            className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="">Select a common reason...</option>
            {commonReasons.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="dispute-reason"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Detailed Reason
          </label>
          <textarea
            id="dispute-reason"
            value={reason}
            onChange={(e) => onChange(e.target.value)}
            rows={6}
            maxLength={AI_LETTER_LIMITS.reason}
            placeholder="Provide a detailed explanation of why this item is inaccurate or incomplete..."
            className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
          <p className="mt-2 text-sm text-gray-500 dark:text-slate-400">
            Be specific and factual. Include dates, amounts, and any relevant
            details.
          </p>
        </div>
      </div>
    </div>
  );
}

// Step 4: Write the letter. Who signs it comes from the profile (ADR-0019).
function Step4Letter({
  accountLast4,
  onChangeAccountLast4,
  loading,
  onGenerate,
}: {
  accountLast4: string;
  onChangeAccountLast4: (value: string) => void;
  loading: boolean;
  onGenerate: () => void;
}) {
  return (
    <div className="py-6">
      <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">
        Your Letter
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-6">
        Your letter is signed with the name in your profile, and the address
        there is its return address.{" "}
        <Link
          href="/settings/profile"
          className="font-medium text-blue-700 dark:text-blue-300 underline"
        >
          Check them in Settings → Profile
        </Link>
      </p>

      <div className="space-y-6">
        <div>
          <label
            htmlFor="dispute-account-last4"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Last four digits of the account (optional)
          </label>
          <input
            id="dispute-account-last4"
            aria-describedby="dispute-account-last4-help"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            pattern="[0-9]{4}"
            value={accountLast4}
            onChange={(e) => onChangeAccountLast4(e.target.value)}
            disabled={loading}
            className="w-32 px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
          <p
            id="dispute-account-last4-help"
            className="mt-2 text-sm text-gray-500 dark:text-slate-400"
          >
            The letter names the account by these digits only. They are not
            sent to the AI that writes it.
          </p>
        </div>

        <div className="pt-4">
          <button
            onClick={onGenerate}
            disabled={loading}
            className="w-full px-6 py-4 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold text-lg"
          >
            {loading ? (
              <span className="flex items-center justify-center">
                <svg
                  className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  ></circle>
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  ></path>
                </svg>
                Generating Letter with AI...
              </span>
            ) : (
              "Generate Dispute Letter with AI"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// Step 5: Review
function Step5Review({
  formData,
  letterContent,
  onEdit,
}: {
  formData: FormData;
  letterContent: string;
  onEdit: (value: string) => void;
}) {
  return (
    <div className="py-6">
      <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">
        Review & Submit
      </h2>
      <p className="text-gray-600 dark:text-slate-300 mb-6">
        Review your dispute letter before submitting
      </p>

      <div className="space-y-6">
        {/* Summary */}
        <div className="bg-gray-50 dark:bg-slate-900 rounded-lg p-6">
          <h3 className="font-semibold text-gray-900 dark:text-white mb-4">
            Dispute Summary
          </h3>
          <dl className="space-y-2">
            <div className="flex">
              <dt className="font-medium text-gray-700 dark:text-slate-200 w-32">
                Bureau:
              </dt>
              <dd className="text-gray-900 dark:text-white capitalize">
                {formData.bureau}
              </dd>
            </div>
            <div className="flex">
              <dt className="font-medium text-gray-700 dark:text-slate-200 w-32">
                Item Type:
              </dt>
              <dd className="text-gray-900 dark:text-white">
                {formData.itemType}
              </dd>
            </div>
            <div className="flex">
              <dt className="font-medium text-gray-700 dark:text-slate-200 w-32">
                Description:
              </dt>
              <dd className="text-gray-900 dark:text-white">
                {formData.itemDescription}
              </dd>
            </div>
            <div className="flex">
              <dt className="font-medium text-gray-700 dark:text-slate-200 w-32">
                Reason:
              </dt>
              <dd className="text-gray-900 dark:text-white">
                {formData.reason}
              </dd>
            </div>
          </dl>
        </div>

        {/* Letter */}
        <div>
          <label
            htmlFor="dispute-letter"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Dispute Letter (Editable)
          </label>
          <textarea
            id="dispute-letter"
            value={letterContent}
            onChange={(e) => onEdit(e.target.value)}
            rows={15}
            className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono text-sm"
          />
          <p className="mt-2 text-sm text-gray-500 dark:text-slate-400">
            You can edit the letter before submitting. Make sure all information
            is accurate.
          </p>
        </div>
      </div>
    </div>
  );
}
