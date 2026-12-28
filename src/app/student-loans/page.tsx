"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import LoanList from "@/components/student-loans/LoanList";
import PortfolioAnalysis from "@/components/student-loans/PortfolioAnalysis";
import {
  BODY_CLASS,
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  PageHeader,
} from "@/components/credit/ScreenParts";

interface StudentLoan {
  loan_id: string;
  loan_type: string;
  servicer_name: string;
  current_balance: number;
  interest_rate: number;
  loan_status: string;
  disbursement_date: string | null;
}

interface PortfolioStats {
  total_loans: number;
  total_debt: number;
  // null when there is no balance to weight by — never 0, which reads as "you pay 0%".
  weighted_interest_rate: number | null;
  loans_by_status: Record<string, number>;
  loans_by_servicer: Record<string, number>;
}

export default function StudentLoansPage() {
  const router = useRouter();
  const [loans, setLoans] = useState<StudentLoan[]>([]);
  const [portfolioStats, setPortfolioStats] = useState<PortfolioStats | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLoans = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      // GET the listing route. This used to POST {user_id: "current-user"} — a
      // hardcoded literal — to /analyze, which takes a `loans` ARRAY as input
      // and answers 400 without one. It 400'd for every user on every visit,
      // and the page showed "Failed to fetch loans" to all of them.
      const response = await fetch("/api/student-loans");

      if (!response.ok) {
        throw new Error("Failed to fetch loans");
      }

      const data = await response.json();
      setLoans(data.loans || []);
      setPortfolioStats(data.analysis || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLoans();
  }, [fetchLoans]);

  const handleCreateDispute = (loanId: string) => {
    router.push(`/disputes/student-loans?loan=${loanId}`);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      {/*
       * There is no "Add loan" action. The table requires an account number the
       * form never collected, so nothing entered could be saved.
       */}
      <PageHeader title="Student loans">
        The loans tracked in your account. This is not a lookup of your federal
        loan records.
      </PageHeader>
      {loading && <LoadingPanel label="Loading your loans..." />}
      {!loading && error && (
        <ErrorPanel
          message="We could not load your student loans."
          onRetry={() => void fetchLoans()}
        />
      )}
      {!loading && !error && loans.length === 0 && (
        <EmptyPanel
          title="No loans tracked yet"
          actions={[
            { href: "/student-loan-agent", label: "Open the student loan guide" },
          ]}
        >
          You cannot add a loan here yet. To see every federal loan you have,
          sign in at studentaid.gov.
        </EmptyPanel>
      )}
      {!loading && !error && loans.length > 0 && (
        <>
          {portfolioStats && (
            <section aria-labelledby="loan-summary">
              <h2
                id="loan-summary"
                className="mb-4 text-xl font-semibold text-gray-900 dark:text-white"
              >
                Summary
              </h2>
              <PortfolioAnalysis stats={portfolioStats} />
            </section>
          )}
          <section className="rounded-xl border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800">
            <div className="border-b border-gray-200 p-6 dark:border-slate-700">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                Your loans
              </h2>
              <p className={`mt-1 ${BODY_CLASS}`}>
                {loans.length} {loans.length === 1 ? "loan" : "loans"} tracked
              </p>
            </div>
            <LoanList
              loans={loans}
              onCreateDispute={handleCreateDispute}
            />
          </section>
        </>
      )}
    </div>
  );
}
