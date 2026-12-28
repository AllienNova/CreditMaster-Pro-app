"use client";

import { useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/ui/Toast";
import type {
  NegotiationSummary,
  NegotiationOpportunity,
  BillNegotiation,
  NegotiationType,
} from "@/lib/financial/types/bill-negotiation.types";
import { StatTile } from "./AccountRows";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";
import { ownTalkingPoints, withoutAssumedOffers } from "./negotiationText";

interface NegotiationData {
  summary: NegotiationSummary;
  active: BillNegotiation[];
}

type Tab = "overview" | "opportunities" | "active" | "scripts";

const TAB_LABELS: Record<Tab, string> = {
  overview: "Overview",
  opportunities: "Bills to ask about",
  active: "In progress",
  scripts: "Scripts",
};

const CARD = "bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm";
const HEADING = "text-lg font-semibold text-gray-900 dark:text-white";
const MUTED = "text-sm text-gray-600 dark:text-slate-300";

const PREPARATION_TIPS = [
  "Find one current price from another provider, so you can quote it truthfully.",
  "Have your latest bill and account number to hand.",
  "If the first person cannot help, ask for the retention team.",
  "Get any new price in writing, with its end date.",
];

async function loadNegotiations(): Promise<NegotiationData> {
  const [overview, active] = await Promise.all([
    fetchJson<{ summary: NegotiationSummary }>(
      "/api/financial/bills/negotiate",
    ),
    fetchJson<{ negotiations?: BillNegotiation[] }>(
      "/api/financial/bills/negotiate?view=active",
    ),
  ]);
  return { summary: overview.summary, active: active.negotiations ?? [] };
}

export default function BillNegotiationAssistant() {
  const { data, failed, reload } = useLoad(loadNegotiations);
  const [selectedNegotiation, setSelectedNegotiation] =
    useState<BillNegotiation | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [selectedOpportunity, setSelectedOpportunity] =
    useState<NegotiationOpportunity | null>(null);
  const { error: showError, success: showSuccess } = useToast();

  const startNegotiation = async (
    opportunity: NegotiationOpportunity,
    negotiationType: NegotiationType,
    targetAmount: number,
  ) => {
    try {
      const response = await fetch("/api/financial/bills/negotiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billId: opportunity.billId,
          negotiationType,
          targetAmount,
        }),
      });
      if (!response.ok) throw new Error(`Start: ${response.status}`);

      const result = await response.json();
      setSelectedNegotiation(result.negotiation);
      setActiveTab("scripts");
      setSelectedOpportunity(null);
      showSuccess("Your scripts are ready.");
      void reload();
    } catch (error) {
      console.error("Failed to start negotiation:", error);
      showError("Failed to start negotiation");
    }
  };

  const recordAttempt = async (
    negotiationId: string,
    method: "phone" | "email" | "chat",
    outcome: "success" | "partial_success" | "rejected" | "pending",
    offeredAmount?: number,
    notes?: string,
  ) => {
    try {
      const response = await fetch(
        `/api/financial/bills/negotiate/${negotiationId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ method, outcome, offeredAmount, notes }),
        },
      );
      if (!response.ok) throw new Error(`Record: ${response.status}`);

      const result = await response.json();
      setSelectedNegotiation(result.negotiation);
      showSuccess("Attempt recorded.");
      void reload();
    } catch (error) {
      console.error("Failed to record attempt:", error);
      showError("Failed to record attempt");
    }
  };

  if (failed) {
    return (
      <LoadError
        message="Your negotiations could not be loaded."
        onRetry={() => void reload()}
      />
    );
  }
  if (!data) return <LoadingPanel label="Loading your negotiations" />;

  const { summary, active } = data;
  const tabs = (Object.keys(TAB_LABELS) as Tab[]).filter(
    (tab) => tab !== "scripts" || selectedNegotiation,
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatTile
          label="Monthly Savings"
          value={formatUsd(summary.monthlySavings, 2)}
          note="From the new prices you recorded"
        />
        <StatTile
          label="Success Rate"
          value={
            summary.completedNegotiations > 0
              ? `${summary.successRate.toFixed(0)}%`
              : "No results yet"
          }
          note={`${summary.completedNegotiations} completed`}
        />
        <StatTile
          label="Active"
          value={String(summary.activeNegotiations)}
          note="In progress"
        />
      </div>

      <div
        role="group"
        aria-label="Negotiation sections"
        className="flex flex-wrap gap-x-8 border-b border-gray-200 dark:border-slate-700"
      >
        {tabs.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={`py-4 px-1 border-b-2 font-medium text-sm ${activeTab === tab ? "border-emerald-600 text-emerald-700 dark:text-emerald-300" : "border-transparent text-gray-600 dark:text-slate-300"}`}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <OverviewTab recentSuccesses={summary.recentSuccesses} />
      )}
      {activeTab === "opportunities" && (
        <OpportunitiesTab
          opportunities={summary.topOpportunities}
          onStartNegotiation={setSelectedOpportunity}
        />
      )}
      {activeTab === "active" && (
        <ActiveNegotiationsTab
          negotiations={active}
          onSelect={(negotiation) => {
            setSelectedNegotiation(negotiation);
            setActiveTab("scripts");
          }}
        />
      )}
      {activeTab === "scripts" && selectedNegotiation && (
        <ScriptsTab
          negotiation={selectedNegotiation}
          onRecordAttempt={recordAttempt}
        />
      )}

      {selectedOpportunity && (
        <StartNegotiationModal
          opportunity={selectedOpportunity}
          onStart={startNegotiation}
          onClose={() => setSelectedOpportunity(null)}
        />
      )}
    </div>
  );
}

function OverviewTab({
  recentSuccesses,
}: {
  recentSuccesses: BillNegotiation[];
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className={CARD}>
        <h2 className={`${HEADING} mb-4`}>Before you call</h2>
        <ul className="list-disc list-inside space-y-2 text-gray-700 dark:text-slate-200">
          {PREPARATION_TIPS.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>

      <section className={CARD}>
        <h2 className={`${HEADING} mb-4`}>Bills you lowered</h2>
        {recentSuccesses.length === 0 && (
          <p className={MUTED}>None recorded yet.</p>
        )}
        <ul className="space-y-4">
          {recentSuccesses.map((success) => (
            <li
              key={success.id}
              className="flex justify-between gap-4 text-gray-900 dark:text-white"
            >
              <span>{success.merchantName}</span>
              <span>
                {formatUsd(success.currentAmount, 2)} to{" "}
                {formatUsd(
                  success.currentAmount - (success.actualSavings ?? 0),
                  2,
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/**
 * The response also carries a savings figure, a confidence and a reason for each
 * bill. All three come from a fixed price table, so only the bill is shown.
 */
function OpportunitiesTab({
  opportunities,
  onStartNegotiation,
}: {
  opportunities: NegotiationOpportunity[];
  onStartNegotiation: (opp: NegotiationOpportunity) => void;
}) {
  if (opportunities.length === 0) {
    return (
      <EmptyPanel title="No bills to ask about yet">
        <p className={`${MUTED} mb-4`}>
          Internet, phone and insurance bills you add will appear here.
        </p>
        <Link href="/financial/bills" className={ACTION_CLASS}>
          Go to your bills
        </Link>
      </EmptyPanel>
    );
  }

  return (
    <div className="space-y-4">
      <p className={MUTED}>
        Providers sometimes lower bills like these when asked. We do not know
        what yours will offer.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {opportunities.map((opp) => (
          <div key={opp.billId} className={CARD}>
            <h2 className={HEADING}>{opp.merchantName}</h2>
            <p className={`${MUTED} capitalize`}>{opp.category}</p>
            <p className="my-4 text-gray-900 dark:text-white">
              You pay {formatUsd(opp.currentAmount, 2)}
            </p>
            <button
              type="button"
              onClick={() => onStartNegotiation(opp)}
              className={ACTION_CLASS}
            >
              Prepare to ask
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ActiveNegotiationsTab({
  negotiations,
  onSelect,
}: {
  negotiations: BillNegotiation[];
  onSelect: (n: BillNegotiation) => void;
}) {
  if (negotiations.length === 0) {
    return (
      <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-xl">
        <p className="text-gray-500 dark:text-slate-400">
          No active negotiations.
        </p>
        <p className="text-sm text-gray-400 dark:text-slate-500 mt-2">
          Choose one from Bills to ask about.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {negotiations.map((neg) => (
        <button
          key={neg.id}
          type="button"
          className={`${CARD} block w-full text-left`}
          onClick={() => onSelect(neg)}
        >
          <span className="block font-semibold text-gray-900 dark:text-white">
            {neg.merchantName}
          </span>
          <span className={`${MUTED} block capitalize`}>
            {neg.negotiationType.replaceAll("_", " ")},{" "}
            {neg.status.replaceAll("_", " ")}
          </span>
          <span className={`${MUTED} mt-4 block`}>
            Your target {formatUsd(neg.targetAmount, 2)},{" "}
            {neg.attemptHistory.length}{" "}
            {neg.attemptHistory.length === 1 ? "attempt" : "attempts"}
          </span>
        </button>
      ))}
    </div>
  );
}

function ScriptsTab({
  negotiation,
  onRecordAttempt,
}: {
  negotiation: BillNegotiation;
  onRecordAttempt: (
    id: string,
    method: "phone" | "email" | "chat",
    outcome: "success" | "partial_success" | "rejected" | "pending",
    offeredAmount?: number,
    notes?: string,
  ) => void;
}) {
  const [activeScript, setActiveScript] = useState<
    "phone" | "email" | "chat" | "retention"
  >("phone");
  const [showRecordModal, setShowRecordModal] = useState(false);

  const scripts = negotiation.scripts;
  const scriptText = scripts
    ? withoutAssumedOffers(
        scripts[`${activeScript}Script`],
        negotiation.comparisonData?.competitors,
      )
    : "";
  const talkingPoints = ownTalkingPoints(negotiation);
  const contactInfo = negotiation.contactInfo;

  return (
    <div className="space-y-6">
      {contactInfo?.phone && (
        <div className={CARD}>
          <h2 className="font-semibold text-gray-900 dark:text-white mb-4">
            Contact Information
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {contactInfo.phone && (
              <div>
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Phone
                </p>
                <p className="font-medium text-gray-900 dark:text-white">
                  {contactInfo.phone}
                </p>
              </div>
            )}
            {contactInfo.retentionDepartment && (
              <div>
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Ask For
                </p>
                <p className="font-medium text-gray-900 dark:text-white">
                  {contactInfo.retentionDepartment}
                </p>
              </div>
            )}
          </div>
          <p className={`${MUTED} mt-4`}>
            Check the number against your bill before you call.
          </p>
        </div>
      )}

      {/* Talking Points */}
      {talkingPoints.length > 0 && (
        <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm">
          <h2 className="font-semibold text-gray-900 dark:text-white mb-4">
            Key Talking Points
          </h2>
          <ul className="space-y-2">
            {talkingPoints.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-gray-700 dark:text-slate-300">
                  {point}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Script Tabs */}
      {scripts && (
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm overflow-hidden">
          <div className="border-b border-gray-200 dark:border-slate-700">
            <div role="group" aria-label="Script type" className="flex">
              {(["phone", "email", "chat", "retention"] as const).map(
                (type) => (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={activeScript === type}
                    onClick={() => setActiveScript(type)}
                    className={`flex-1 py-3 px-4 text-sm font-medium capitalize ${activeScript === type ? "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border-b-2 border-emerald-600" : "text-gray-500 dark:text-slate-400 hover:bg-gray-50 dark:hover:bg-slate-700"}`}
                  >
                    {type === "retention"
                      ? "Retention"
                      : type === "phone"
                        ? "Phone"
                        : type === "email"
                          ? "Email"
                          : "Chat"}
                  </button>
                ),
              )}
            </div>
          </div>
          <div className="p-6">
            <p className={`${MUTED} mb-4`}>
              Replace anything in [brackets]. Only quote a price you have
              actually found.
            </p>
            <pre className="whitespace-pre-wrap text-sm text-gray-700 dark:text-slate-300 font-sans leading-relaxed">
              {scriptText}
            </pre>
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(scriptText)}
              className="mt-4 px-4 py-2 text-sm bg-gray-100 text-gray-700 dark:text-slate-300 rounded-lg hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"
            >
              Copy Script
            </button>
          </div>
        </div>
      )}

      {/* Record Attempt Button */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setShowRecordModal(true)}
          className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium"
        >
          Record how it went
        </button>
      </div>

      {/* Record Attempt Modal */}
      {showRecordModal && (
        <RecordAttemptModal
          negotiationId={negotiation.id}
          onRecord={onRecordAttempt}
          onClose={() => setShowRecordModal(false)}
        />
      )}
    </div>
  );
}

function RecordAttemptModal({
  negotiationId,
  onRecord,
  onClose,
}: {
  negotiationId: string;
  onRecord: (
    id: string,
    method: "phone" | "email" | "chat",
    outcome: "success" | "partial_success" | "rejected" | "pending",
    offeredAmount?: number,
    notes?: string,
  ) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<"phone" | "email" | "chat">("phone");
  const [outcome, setOutcome] = useState<
    "success" | "partial_success" | "rejected" | "pending"
  >("pending");
  const [offeredAmount, setOfferedAmount] = useState("");
  const [notes, setNotes] = useState("");

  const handleSubmit = () => {
    onRecord(
      negotiationId,
      method,
      outcome,
      offeredAmount ? parseFloat(offeredAmount) : undefined,
      notes || undefined,
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Record attempt"
        className="bg-white dark:bg-slate-800 rounded-xl p-6 w-full max-w-md max-h-full overflow-y-auto"
      >
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Record Attempt
        </h2>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="attempt-method"
              className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
            >
              Method
            </label>
            <select
              id="attempt-method"
              value={method}
              onChange={(e) =>
                setMethod(e.target.value as "phone" | "email" | "chat")
              }
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
            >
              <option value="phone">Phone</option>
              <option value="email">Email</option>
              <option value="chat">Chat</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="attempt-outcome"
              className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
            >
              Outcome
            </label>
            <select
              id="attempt-outcome"
              value={outcome}
              onChange={(e) =>
                setOutcome(
                  e.target.value as
                    | "success"
                    | "partial_success"
                    | "rejected"
                    | "pending",
                )
              }
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
            >
              <option value="success">Success - Got the discount!</option>
              <option value="partial_success">
                Partial Success - Got some discount
              </option>
              <option value="pending">Pending - Waiting for response</option>
              <option value="rejected">Rejected - No discount offered</option>
            </select>
          </div>

          {(outcome === "success" || outcome === "partial_success") && (
            <div>
              <label
                htmlFor="offered-amount"
                className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
              >
                New Monthly Amount
              </label>
              <input
                id="offered-amount"
                type="number"
                value={offeredAmount}
                onChange={(e) => setOfferedAmount(e.target.value)}
                placeholder="e.g., 45.00"
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="attempt-notes"
              className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
            >
              Notes
            </label>
            <textarea
              id="attempt-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What happened during the call?"
              rows={3}
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
            />
          </div>
        </div>

        <div className="flex gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

function StartNegotiationModal({
  opportunity,
  onStart,
  onClose,
}: {
  opportunity: NegotiationOpportunity;
  onStart: (
    opp: NegotiationOpportunity,
    type: NegotiationType,
    targetAmount: number,
  ) => void;
  onClose: () => void;
}) {
  // The suggested approach leans on the fixed price table; start at the plain ask.
  const [selectedType, setSelectedType] =
    useState<NegotiationType>("rate_reduction");
  const [target, setTarget] = useState("");
  const targetAmount = Number(target);
  const isTargetValid =
    targetAmount > 0 && targetAmount < opportunity.currentAmount;

  const negotiationTypes: {
    value: NegotiationType;
    label: string;
    description: string;
  }[] = [
    {
      value: "rate_reduction",
      label: "Rate Reduction",
      description: "Ask for a lower monthly rate",
    },
    {
      value: "loyalty_discount",
      label: "Loyalty Discount",
      description: "Request a discount for being a long-term customer",
    },
    {
      value: "price_match",
      label: "Price Match",
      description: "Match a competitor's lower price",
    },
    {
      value: "cancellation",
      label: "Considering Leaving",
      description: "Say you may leave, and hear what they offer",
    },
    {
      value: "bundle_discount",
      label: "Bundle Discount",
      description: "Combine services for a discount",
    },
  ];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Prepare to ask"
        className="bg-white dark:bg-slate-800 rounded-xl p-6 w-full max-w-lg max-h-full overflow-y-auto"
      >
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
          Prepare to ask
        </h2>
        <p className="text-gray-500 dark:text-slate-400 mb-4">
          {opportunity.merchantName}, {formatUsd(opportunity.currentAmount, 2)} now
        </p>

        <label
          htmlFor="target-amount"
          className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1"
        >
          What would you like to pay instead?
        </label>
        <input
          id="target-amount"
          type="number"
          min="0.01"
          step="0.01"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          className="w-full mb-4 px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-white"
        />

        <div className="space-y-3 mb-6">
          {negotiationTypes.map((type) => (
            <label
              key={type.value}
              className={`flex items-start gap-3 p-4 rounded-lg border cursor-pointer ${
                selectedType === type.value
                  ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-900/20"
                  : "border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700"
              }`}
            >
              <input
                type="radio"
                name="negotiationType"
                value={type.value}
                checked={selectedType === type.value}
                onChange={() => setSelectedType(type.value)}
                className="mt-1"
              />
              <div>
                <p className="font-medium text-gray-900 dark:text-white">
                  {type.label}
                </p>
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  {type.description}
                </p>
              </div>
            </label>
          ))}
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!isTargetValid}
            onClick={() => onStart(opportunity, selectedType, targetAmount)}
            className="flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50"
          >
            Write my scripts
          </button>
        </div>
      </div>
    </div>
  );
}
