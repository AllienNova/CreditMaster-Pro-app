/**
 * Goodwill Letter Generator Component
 *
 * Writes a letter asking a creditor to remove a late payment as a courtesy.
 * The route writes the body from the user's answers and signs it with the
 * name and address in their profile; a profile without them gets a link to
 * Settings → Profile instead of a letter.
 */

"use client";

import { useState } from "react";
import Link from "next/link";
import { localCalendarDate } from "@/lib/letters/letter-parts";

interface GoodwillFormData {
  creditorName: string;
  accountNumber: string;
  latePaymentDate: string;
  reason: string;
  /** "" until the user chooses: an unchosen answer is never claimed. */
  customerFor: string;
  otherLatePayments: string;
  circumstances: string;
}

/** 201: the saved letter. */
interface GoodwillCreated {
  data: { letterContent: string };
}

/** 4xx/5xx: why not, and for 422 `profile_incomplete`, what is missing. */
interface GoodwillRefused {
  error?: string;
  reason?: string;
}

interface Failure {
  message: string;
  needsProfile: boolean;
}

const COULD_NOT_WRITE = "We couldn't write your letter. Try again.";

const reasons = [
  { label: "Financial Hardship", description: "Job loss, medical bills, etc." },
  { label: "Oversight/Mistake", description: "Forgot to pay, autopay failed" },
  { label: "Medical Emergency", description: "Hospitalization, illness" },
  { label: "Family Emergency", description: "Death, divorce, etc." },
  { label: "Natural Disaster", description: "Hurricane, fire, etc." },
  { label: "Identity Theft", description: "Fraudulent charges" },
  { label: "Other", description: "Other valid reason" },
];

function goodwillRequest(form: GoodwillFormData) {
  const circumstances = form.circumstances.trim();
  return {
    creditorName: form.creditorName,
    accountNumber: form.accountNumber,
    latePaymentDate: form.latePaymentDate,
    letterDate: localCalendarDate(new Date()),
    reason: form.reason,
    ...(form.customerFor ? { customerFor: form.customerFor } : {}),
    ...(form.otherLatePayments
      ? { otherLatePayments: form.otherLatePayments }
      : {}),
    ...(circumstances ? { circumstances } : {}),
  };
}

export default function GoodwillLetterGenerator() {
  const [formData, setFormData] = useState<GoodwillFormData>({
    creditorName: "",
    accountNumber: "",
    latePaymentDate: "",
    reason: reasons[0].label,
    customerFor: "",
    otherLatePayments: "",
    circumstances: "",
  });
  const [generatedLetter, setGeneratedLetter] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFailure(null);

    try {
      const response = await fetch("/api/credit-repair/goodwill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(goodwillRequest(formData)),
      });
      const body = (await response.json()) as GoodwillCreated & GoodwillRefused;

      if (!response.ok) {
        setFailure({
          message: body.error ?? COULD_NOT_WRITE,
          needsProfile: body.reason === "profile_incomplete",
        });
        return;
      }

      setGeneratedLetter(body.data.letterContent);
      setShowPreview(true);
    } catch {
      // Not JSON, or no answer at all: nothing the route said to show.
      setFailure({ message: COULD_NOT_WRITE, needsProfile: false });
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!generatedLetter) return;

    const blob = new Blob([generatedLetter], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `goodwill-letter-${formData.creditorName}-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto p-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 to-emerald-600 rounded-lg p-8 text-white mb-6">
        <h1 className="text-3xl font-bold mb-2">Goodwill Letter Generator</h1>
        <p className="text-blue-100">
          AI-powered personalized letters asking a creditor to remove a late payment
        </p>
      </div>

      {/* Info Banner */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
        <h3 className="font-semibold text-blue-800 mb-2">
          What is a Goodwill Letter?
        </h3>
        <p className="text-sm text-blue-700">
          A goodwill letter asks your creditor to remove a late payment as a
          courtesy. It works best if:
        </p>
        <ul className="list-disc list-inside text-sm text-blue-700 mt-2 space-y-1">
          <li>You have a good payment history (one-time mistake)</li>
          <li>You've been a customer for a while</li>
          <li>You had a valid reason for the late payment</li>
          <li>The account is now current</li>
        </ul>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Form */}
        <div className="bg-white dark:bg-slate-800 rounded-lg shadow-lg p-6">
          <h2 className="text-2xl font-bold mb-4">Generate Goodwill Letter</h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Creditor Name */}
            <div>
              <label
                htmlFor="goodwill-creditor"
                className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
              >
                Creditor Name *
              </label>
              <input
                id="goodwill-creditor"
                type="text"
                value={formData.creditorName}
                onChange={(e) =>
                  setFormData({ ...formData, creditorName: e.target.value })
                }
                placeholder="e.g., Capital One, Chase, Discover"
                required
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            {/* Account Number */}
            <div>
              <label
                htmlFor="goodwill-account"
                className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
              >
                Account Number (last 4 digits) *
              </label>
              <input
                id="goodwill-account"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{4}"
                title="The last four digits of the account number"
                value={formData.accountNumber}
                onChange={(e) =>
                  setFormData({ ...formData, accountNumber: e.target.value })
                }
                placeholder="XXXX"
                maxLength={4}
                required
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            {/* Late Payment Date */}
            <div>
              <label
                htmlFor="goodwill-late-date"
                className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
              >
                Late Payment Date *
              </label>
              <input
                id="goodwill-late-date"
                type="date"
                value={formData.latePaymentDate}
                onChange={(e) =>
                  setFormData({ ...formData, latePaymentDate: e.target.value })
                }
                required
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            {/* Reason */}
            <div>
              <label
                htmlFor="goodwill-reason"
                className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
              >
                Reason for Late Payment *
              </label>
              <select
                id="goodwill-reason"
                value={formData.reason}
                onChange={(e) =>
                  setFormData({ ...formData, reason: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              >
                {reasons.map((reason) => (
                  <option key={reason.label} value={reason.label}>
                    {reason.label} - {reason.description}
                  </option>
                ))}
              </select>
            </div>

            {/* Customer For */}
            <div>
              <label
                htmlFor="goodwill-customer-for"
                className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
              >
                How long have you been a customer?
              </label>
              <select
                id="goodwill-customer-for"
                value={formData.customerFor}
                onChange={(e) =>
                  setFormData({ ...formData, customerFor: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="">Prefer not to say</option>
                <option value="<1">Less than 1 year</option>
                <option value="1-2">1-2 years</option>
                <option value="3-5">3-5 years</option>
                <option value="5+">5+ years</option>
              </select>
            </div>

            {/* Other Late Payments */}
            <div>
              <label
                htmlFor="goodwill-other-late"
                className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
              >
                Other late payments with this creditor
              </label>
              <select
                id="goodwill-other-late"
                value={formData.otherLatePayments}
                onChange={(e) =>
                  setFormData({ ...formData, otherLatePayments: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="">Prefer not to say</option>
                <option value="none">None, this was the only one</option>
                <option value="1-2">1-2 others</option>
                <option value="3-5">3-5 others</option>
                <option value="6+">6 or more others</option>
              </select>
            </div>

            {/* Circumstances */}
            <div>
              <label
                htmlFor="goodwill-circumstances"
                className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
              >
                What happened, in your words (optional)
              </label>
              <textarea
                id="goodwill-circumstances"
                aria-describedby="goodwill-circumstances-help"
                value={formData.circumstances}
                onChange={(e) =>
                  setFormData({ ...formData, circumstances: e.target.value })
                }
                placeholder="Any additional details about your situation..."
                rows={3}
                maxLength={1000}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <p
                id="goodwill-circumstances-help"
                className="text-xs text-gray-500 dark:text-slate-400 mt-1"
              >
                The letter is written from this. Leave out account numbers:
                the letter adds the account reference itself.
              </p>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed font-semibold"
            >
              {loading ? "Generating Letter..." : "Generate Goodwill Letter"}
            </button>

            {failure && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-lg"
              >
                <p className="text-red-600 text-sm">{failure.message}</p>
                {failure.needsProfile && (
                  <Link
                    href="/settings/profile"
                    className="mt-2 inline-block text-sm font-semibold text-red-700 underline"
                  >
                    Open Settings → Profile
                  </Link>
                )}
              </div>
            )}
          </form>
        </div>

        {/* Preview */}
        <div className="bg-white dark:bg-slate-800 rounded-lg shadow-lg p-6">
          <h2 className="text-2xl font-bold mb-4">Letter Preview</h2>

          {!showPreview && (
            <div className="flex items-center justify-center h-64 bg-gray-50 dark:bg-slate-900 rounded-lg">
              <p className="text-gray-500 dark:text-slate-400">
                Fill out the form to generate your goodwill letter
              </p>
            </div>
          )}

          {showPreview && generatedLetter && (
            <div className="space-y-4">
              <div className="bg-gray-50 dark:bg-slate-900 rounded-lg p-4 max-h-96 overflow-y-auto">
                <pre className="whitespace-pre-wrap text-sm text-gray-800 dark:text-slate-100 font-mono">
                  {generatedLetter}
                </pre>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={handleDownload}
                  className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                >
                  Download Letter
                </button>
                <button
                  onClick={() => navigator.clipboard.writeText(generatedLetter)}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                >
                  Copy to Clipboard
                </button>
              </div>

              <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <h3 className="font-semibold text-yellow-800 mb-2">
                  Next Steps:
                </h3>
                <ol className="list-decimal list-inside space-y-1 text-sm text-yellow-700">
                  <li>Print and sign the letter</li>
                  <li>Send via certified mail with return receipt</li>
                  <li>Wait 30-60 days for response</li>
                  <li>If denied, try again in 6 months</li>
                  <li>Consider calling after sending letter</li>
                </ol>
              </div>

              <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <h3 className="font-semibold text-blue-800 mb-2">Pro Tips:</h3>
                <ul className="list-disc list-inside space-y-1 text-sm text-blue-700">
                  <li>Be polite and humble in your tone</li>
                  <li>Emphasize your loyalty as a customer</li>
                  <li>Mention if you've resolved the issue</li>
                  <li>Don't demand - ask as a courtesy</li>
                  <li>Follow up with a phone call</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
