"use client";

import { useState } from "react";
import { PANEL_CLASS, SECONDARY_BUTTON_CLASS } from "@/components/credit/ScreenParts";
import { toCalendarDate } from "@/components/financial/calendarDate";

interface StudentLoan {
  loan_id: string;
  loan_type: string;
  servicer_name: string;
  current_balance: number;
  interest_rate: number;
  loan_status: string;
  disbursement_date: string | null;
}

interface LoanCardProps {
  loan: StudentLoan;
  onCreateDispute: (loanId: string) => void;
}

export default function LoanCard({
  loan,
  onCreateDispute,
}: LoanCardProps) {
  const [expanded, setExpanded] = useState(false);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  const formatDate = (dateString: string) => {
    return toCalendarDate(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "current":
      case "in_repayment":
        return "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100";
      case "delinquent":
      case "default":
        return "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100";
      case "deferment":
      case "forbearance":
        return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100";
      case "paid_in_full":
        return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100";
      default:
        return "bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-slate-100";
    }
  };

  return (
    <div className={PANEL_CLASS}>
      {/* Card Header */}
      <div>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                {loan.loan_type
                  .replace(/_/g, " ")
                  .replace(/\b\w/g, (l) => l.toUpperCase())}
              </h3>
              <span
                className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(loan.loan_status)}`}
              >
                {loan.loan_status
                  .replace(/_/g, " ")
                  .replace(/\b\w/g, (l) => l.toUpperCase())}
              </span>
            </div>
            <p className="text-sm text-gray-600 dark:text-slate-300">
              Servicer: {loan.servicer_name}
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {formatCurrency(loan.current_balance)}
            </p>
            <p className="text-sm text-gray-600 dark:text-slate-300">
              {loan.interest_rate}% APR
            </p>
          </div>
        </div>

        {/* Quick Stats */}
        <div className="mt-4 pt-4 border-t border-gray-200 dark:border-slate-700">
          <div>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              Disbursed
            </p>
            <p className="text-sm font-medium text-gray-900 dark:text-white">
              {loan.disbursement_date
                ? formatDate(loan.disbursement_date)
                : "Not recorded"}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3 mt-4">
          <button
            type="button"
            onClick={() => onCreateDispute(loan.loan_id)}
            className={`${SECONDARY_BUTTON_CLASS} flex-1`}
          >
            Create dispute
          </button>
          <button
            type="button"
            aria-label={expanded ? "Hide loan details" : "Show loan details"}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className={SECONDARY_BUTTON_CLASS}
          >
            <svg
              aria-hidden="true"
              className={`w-5 h-5 transition-transform ${expanded ? "rotate-180" : ""}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* Expanded Details */}
      {expanded && (
        <div className="mt-4 border-t border-gray-200 dark:border-slate-700">
          <div className="pt-4 space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  Loan reference
                </p>
                <p className="text-sm font-medium text-gray-900 dark:text-white font-mono">
                  {loan.loan_id}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  Loan type
                </p>
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  {loan.loan_type.replace(/_/g, " ")}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
