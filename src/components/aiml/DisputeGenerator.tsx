"use client";

import { useState } from "react";
import Link from "next/link";
import type { Bureau } from "@/types/credit-bureau";
import { BUREAU_NAMES } from "@/lib/credit-bureau/dispute-addresses";
import { AI_LETTER_LIMITS } from "@/lib/disputes/ai-letter-limits";
import {
  requestAiLetter,
  type ComplianceReview,
} from "@/lib/disputes/ai-letter-client";

interface Failure {
  message: string;
  /** The letter cannot be signed until the profile has a name and address. */
  needsProfile: boolean;
}

const BUREAUS = Object.keys(BUREAU_NAMES) as Bureau[];
const RISK_LABELS: Record<ComplianceReview["riskLevel"], string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};
const COULD_NOT_COPY = "Couldn't copy the letter. Select it and copy it yourself.";
const FIELD_CLASS =
  "w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500";
const LABEL_CLASS = "block text-sm font-medium mb-2";

function isBureau(value: string): value is Bureau {
  return (BUREAUS as string[]).includes(value);
}

export default function DisputeGenerator() {
  const [bureau, setBureau] = useState<Bureau | "">("");
  const [itemDescription, setItemDescription] = useState("");
  const [reason, setReason] = useState("");
  const [additionalContext, setAdditionalContext] = useState("");
  const [accountLast4, setAccountLast4] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  const [disputeLetter, setDisputeLetter] = useState("");
  const [complianceReview, setComplianceReview] =
    useState<ComplianceReview | null>(null);
  const [copyNote, setCopyNote] = useState("");
  const [writtenFor, setWrittenFor] = useState<string | null>(null);
  // Counts failures, so the same message twice is a new alert, announced again.
  const [failures, setFailures] = useState(0);

  // The letter, and its check, belong to the details they were written from:
  // changing a detail hides them, rather than offering a letter about another dispute.
  const details = JSON.stringify([bureau, itemDescription, reason, additionalContext, accountLast4]);
  const letterHolds = disputeLetter !== "" && writtenFor === details;
  const status = letterHolds
    ? `Your letter is written below.${reviewSummary(complianceReview)}`
    : disputeLetter
      ? "You changed the details after the letter was written. Write it again for these details."
      : "";

  const fail = (message: string, needsProfile = false) => {
    setError({ message, needsProfile });
    setFailures((count) => count + 1);
  };

  // What the route would refuse is asked for here, before anything is sent.
  const checkInput = (): { ready: true; bureau: Bureau } | { ready: false; message: string } => {
    if (!bureau) return { ready: false, message: "Choose the bureau the letter goes to" };
    if (!itemDescription.trim()) {
      return { ready: false, message: "Describe the item you are disputing" };
    }
    if (!reason.trim()) return { ready: false, message: "Say why you are disputing it" };
    if (accountLast4 && !/^\d{4}$/.test(accountLast4)) {
      return { ready: false, message: "Enter the last four digits of the account number" };
    }
    return { ready: true, bureau };
  };

  const handleGenerate = async () => {
    setError(null);
    setDisputeLetter("");
    setComplianceReview(null);
    setCopyNote("");
    const checked = checkInput();
    if (!checked.ready) {
      fail(checked.message);
      return;
    }

    setLoading(true);
    const requested = details;
    const answer = await requestAiLetter({
      bureau: checked.bureau,
      itemDescription,
      reason,
      additionalContext,
      accountLast4,
      reviewCompliance: true,
    });
    setLoading(false);
    if (!answer.written) {
      fail(answer.message, answer.needsProfile);
      return;
    }
    setDisputeLetter(answer.letter);
    setComplianceReview(answer.review);
    setWrittenFor(requested);
  };

  // Says "Copied" only once the clipboard has the letter. A browser without one
  // (an insecure page) throws here too.
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(disputeLetter);
      setCopyNote("Copied");
    } catch {
      setCopyNote(COULD_NOT_COPY);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([disputeLetter], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dispute-letter.txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="dispute-generator">
      <div className="max-w-4xl mx-auto p-6">
        <h2 className="text-3xl font-bold mb-6">
          AI-Powered Dispute Letter Generator
        </h2>
        <p className="text-gray-600 dark:text-slate-300 mb-2">
          Write a letter asking a credit bureau to reinvestigate an item on your
          report. Fynvita does not send it or file a dispute for you.
        </p>
        <p className="text-gray-600 dark:text-slate-300 mb-8">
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
          {/* Dispute Details */}
          <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
            <h3 className="text-xl font-semibold mb-4">Dispute Details</h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="generator-bureau" className={LABEL_CLASS}>
                  Credit bureau
                </label>
                <select
                  id="generator-bureau"
                  disabled={loading}
                  value={bureau}
                  onChange={(e) =>
                    setBureau(isBureau(e.target.value) ? e.target.value : "")
                  }
                  className={FIELD_CLASS}
                >
                  <option value="">Choose a bureau...</option>
                  {BUREAUS.map((id) => (
                    <option key={id} value={id}>
                      {BUREAU_NAMES[id]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="generator-item" className={LABEL_CLASS}>
                  The item you are disputing
                </label>
                <textarea
                  id="generator-item"
                  disabled={loading}
                  aria-describedby="generator-item-help"
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                  className={FIELD_CLASS}
                  rows={3}
                  maxLength={AI_LETTER_LIMITS.itemDescription}
                  placeholder="e.g. Capital One credit card, reported 30 days late in March 2024"
                />
                <p
                  id="generator-item-help"
                  className="mt-2 text-sm text-gray-500 dark:text-slate-400"
                >
                  Leave out account numbers: you can add the last four digits
                  below.
                </p>
              </div>
              <div>
                <label htmlFor="generator-reason" className={LABEL_CLASS}>
                  Why you are disputing it
                </label>
                <textarea
                  id="generator-reason"
                  disabled={loading}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className={FIELD_CLASS}
                  rows={4}
                  maxLength={AI_LETTER_LIMITS.reason}
                  placeholder="e.g. I paid on time; my bank statement shows the payment on March 3."
                />
              </div>
              <div>
                <label htmlFor="generator-context" className={LABEL_CLASS}>
                  More context (optional)
                </label>
                <textarea
                  id="generator-context"
                  disabled={loading}
                  value={additionalContext}
                  onChange={(e) => setAdditionalContext(e.target.value)}
                  className={FIELD_CLASS}
                  rows={3}
                  maxLength={AI_LETTER_LIMITS.additionalContext}
                  placeholder="e.g. I have the bank statement showing the payment."
                />
              </div>
              <div>
                <label htmlFor="generator-account-last4" className={LABEL_CLASS}>
                  Last four digits of the account (optional)
                </label>
                <input
                  id="generator-account-last4"
                  disabled={loading}
                  aria-describedby="generator-account-last4-help"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  pattern="[0-9]{4}"
                  value={accountLast4}
                  onChange={(e) => setAccountLast4(e.target.value)}
                  className="w-32 px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                />
                <p
                  id="generator-account-last4-help"
                  className="mt-2 text-sm text-gray-500 dark:text-slate-400"
                >
                  The letter names the account by these digits only. They are
                  not sent to the AI that writes it.
                </p>
              </div>
            </div>
          </div>

          {/* Generate Button */}
          <div>
            <button
              onClick={() => void handleGenerate()}
              disabled={loading}
              className="w-full bg-emerald-600 text-white py-3 px-6 rounded-lg font-semibold hover:bg-emerald-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? "Generating..." : "Generate Dispute Letter"}
            </button>
            {/* Rendered before the letter is, so the letter's arrival is announced. */}
            <p role="status" className="mt-2 text-sm text-gray-600 dark:text-slate-300">
              {status}
            </p>
          </div>

          {/* Error Message */}
          {error && (
            <div
              key={failures}
              role="alert"
              className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg"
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

          {letterHolds && complianceReview && <ComplianceCheck review={complianceReview} />}

          {/* Generated Letter */}
          {letterHolds && (
            <section
              aria-labelledby="generator-letter-heading"
              className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
            >
              <div className="flex justify-between items-center mb-4">
                <h3 id="generator-letter-heading" className="text-xl font-semibold">
                  Generated Dispute Letter
                </h3>
                <div className="space-x-2">
                  <button
                    onClick={() => void handleCopy()}
                    className="px-4 py-2 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-gray-300 transition-colors"
                  >
                    Copy
                  </button>
                  <button
                    onClick={handleDownload}
                    className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
                  >
                    Download
                  </button>
                </div>
              </div>
              <p role="status" className="text-sm text-gray-600 dark:text-slate-300 mb-2">
                {copyNote}
              </p>
              <div className="bg-gray-50 dark:bg-slate-900 p-4 rounded-lg">
                <pre className="whitespace-pre-wrap font-sans text-sm">
                  {disputeLetter}
                </pre>
              </div>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-4">
                Written with AI. Read every line before you send it.
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** A check that calls the letter compliant and lists issues anyway has found issues. */
function isClean(review: ComplianceReview): boolean {
  return review.compliant && review.issues.length === 0;
}

/** The check's outcome, said with the letter's arrival: its own section is not announced. */
function reviewSummary(review: ComplianceReview | null): string {
  if (!review) return "";
  return isClean(review)
    ? " The compliance check found no issues."
    : " The compliance check found issues: they are listed above the letter.";
}

function ComplianceCheck({ review }: { review: ComplianceReview }) {
  const clean = isClean(review);
  const heading = clean
    ? "AI compliance check: no issues found"
    : "AI compliance check: issues found";
  return (
    <section
      aria-labelledby="generator-compliance-heading"
      className={`rounded-lg p-4 ${
        clean
          ? "bg-green-50 border border-green-200"
          : "bg-yellow-50 border border-yellow-200"
      }`}
    >
      <h4 id="generator-compliance-heading" className="font-semibold mb-2">
        {heading}
      </h4>
      <p className="text-sm mb-2">Risk level: {RISK_LABELS[review.riskLevel]}</p>
      {!review.compliant && review.issues.length === 0 && (
        <p className="text-sm mb-2">The check did not list them.</p>
      )}
      {review.issues.length > 0 && (
        <div className="mb-2">
          <p className="text-sm font-medium">Issues:</p>
          <ul className="list-disc list-inside text-sm">
            {review.issues.map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
      {review.recommendations.length > 0 && (
        <div className="mb-2">
          <p className="text-sm font-medium">Recommendations:</p>
          <ul className="list-disc list-inside text-sm">
            {review.recommendations.map((rec, i) => (
              <li key={i}>{rec}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs">
        This check is written by AI and is not legal advice.
      </p>
    </section>
  );
}
