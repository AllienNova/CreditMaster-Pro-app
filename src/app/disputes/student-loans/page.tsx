"use client";

/**
 * Drafts a dispute letter for one of the reader's tracked student loans.
 * The letter comes from /api/disputes/generate-student-loan; nothing is sent.
 */

import { Suspense, useCallback, useEffect, useId, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BODY_CLASS,
  EmptyPanel,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

interface TrackedLoan {
  loan_id: string;
  loan_type: string;
  servicer_name: string;
  current_balance: number | string | null;
  interest_rate: number | string | null;
  loan_status: string;
}

interface DisputeDraft {
  letter_content: string;
  target: string;
  recommended_actions: string[];
}

const ERROR_TYPES = [
  "Incorrect balance",
  "Payment not credited",
  "Incorrect loan status",
  "Incorrect interest rate",
  "Loan does not belong to me",
  "Incorrect late payment",
] as const;

const SELECT_CLASS =
  "mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white";
const LABEL_CLASS =
  "block text-sm font-medium text-gray-700 dark:text-slate-200";

async function fetchLoans(): Promise<TrackedLoan[]> {
  const response = await fetch("/api/student-loans");
  if (!response.ok) throw new Error("Could not load student loans");
  const data: { loans?: TrackedLoan[] } = await response.json();
  return data.loans ?? [];
}

async function requestDraft(
  loan: TrackedLoan,
  errorType: string,
): Promise<DisputeDraft> {
  const response = await fetch("/api/disputes/generate-student-loan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loan: {
        id: loan.loan_id,
        servicer: loan.servicer_name,
        loanType: loan.loan_type,
        balance: Number(loan.current_balance),
        interestRate: Number(loan.interest_rate),
        status: loan.loan_status,
      },
      error_type: errorType,
    }),
  });
  if (!response.ok) throw new Error("Could not write the letter");
  const data: { dispute?: DisputeDraft } = await response.json();
  if (!data.dispute) throw new Error("The letter was empty");
  return data.dispute;
}

function downloadLetter(content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "student-loan-dispute-letter.txt";
  link.click();
  URL.revokeObjectURL(url);
}

function LetterPanel({ draft }: { draft: DisputeDraft }) {
  const [copyStatus, setCopyStatus] = useState("");

  const copyLetter = async () => {
    try {
      await navigator.clipboard.writeText(draft.letter_content);
      setCopyStatus("Letter copied.");
    } catch {
      setCopyStatus("Could not copy. Select the text and copy it instead.");
    }
  };

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Your draft letter to {draft.target}</h2>
      <p className={`mt-2 ${BODY_CLASS}`}>
        Nothing has been sent. Fill in the parts in square brackets, check every
        fact, and confirm that the laws and deadlines it names apply to your
        loan before you send it.
      </p>
      <div
        role="region"
        aria-label="Draft letter"
        tabIndex={0}
        className="mt-4 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
      >
        {draft.letter_content}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void copyLetter()}
          className={PRIMARY_BUTTON_CLASS}
        >
          Copy letter
        </button>
        <button
          type="button"
          onClick={() => downloadLetter(draft.letter_content)}
          className={SECONDARY_BUTTON_CLASS}
        >
          Download as text
        </button>
      </div>
      <p role="status" className={`mt-2 ${BODY_CLASS}`}>
        {copyStatus}
      </p>
      {draft.recommended_actions.length > 0 && (
        <>
          <h3 className={`mt-4 ${SUBHEADING_CLASS}`}>What to do next</h3>
          <ul className={`mt-2 list-disc space-y-1 pl-5 ${BODY_CLASS}`}>
            {draft.recommended_actions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

interface DraftFormProps {
  loans: TrackedLoan[];
  initialLoanId: string | null;
}

function DraftForm({ loans, initialLoanId }: DraftFormProps) {
  const id = useId();
  const [loanId, setLoanId] = useState(
    loans.some((loan) => loan.loan_id === initialLoanId)
      ? (initialLoanId ?? "")
      : loans[0].loan_id,
  );
  const [errorType, setErrorType] = useState("");
  const [draft, setDraft] = useState<DisputeDraft | null>(null);
  const [isWriting, setIsWriting] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  const writeLetter = async () => {
    const loan = loans.find((candidate) => candidate.loan_id === loanId);
    if (!loan || !errorType) return;
    setIsWriting(true);
    setHasFailed(false);
    setDraft(null);
    try {
      setDraft(await requestDraft(loan, errorType));
    } catch {
      setHasFailed(true);
    } finally {
      setIsWriting(false);
    }
  };

  return (
    <>
      <form
        className={PANEL_CLASS}
        onSubmit={(event) => {
          event.preventDefault();
          void writeLetter();
        }}
      >
        <h2 className={HEADING_CLASS}>What is wrong?</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-loan`} className={LABEL_CLASS}>
              Loan
            </label>
            <select
              id={`${id}-loan`}
              value={loanId}
              onChange={(event) => {
                setLoanId(event.target.value);
                setDraft(null);
              }}
              className={SELECT_CLASS}
            >
              {loans.map((loan) => (
                <option key={loan.loan_id} value={loan.loan_id}>
                  {loan.servicer_name} ({loan.loan_id})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-error`} className={LABEL_CLASS}>
              Error
            </label>
            <select
              id={`${id}-error`}
              value={errorType}
              required
              onChange={(event) => {
                setErrorType(event.target.value);
                setDraft(null);
              }}
              className={SELECT_CLASS}
            >
              <option value="">Choose the error</option>
              {ERROR_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="submit"
          disabled={isWriting || !errorType}
          className={`mt-5 ${PRIMARY_BUTTON_CLASS}`}
        >
          {isWriting ? "Writing..." : "Write the letter"}
        </button>
      </form>
      {hasFailed && (
        <ErrorPanel
          message="We could not write the letter."
          onRetry={() => void writeLetter()}
        />
      )}
      {draft && <LetterPanel draft={draft} />}
    </>
  );
}

function StudentLoanDisputes() {
  const initialLoanId = useSearchParams().get("loan");
  const [loans, setLoans] = useState<TrackedLoan[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const loadLoans = useCallback(async () => {
    setHasFailed(false);
    setLoans(null);
    try {
      setLoans(await fetchLoans());
    } catch {
      setHasFailed(true);
    }
  }, []);

  useEffect(() => {
    void loadLoans();
  }, [loadLoans]);

  if (hasFailed) {
    return (
      <ErrorPanel
        message="We could not load your student loans."
        onRetry={() => void loadLoans()}
      />
    );
  }
  if (!loans) return <LoadingPanel label="Loading your loans..." />;
  if (loans.length === 0) {
    return (
      <EmptyPanel
        title="No loans to dispute yet"
        actions={[
          { href: "/student-loan-agent", label: "Open the student loan guide" },
          { href: "/disputes", label: "See your disputes" },
        ]}
      >
        A letter needs the details of a loan tracked in your account, and there
        are none.
      </EmptyPanel>
    );
  }
  return <DraftForm loans={loans} initialLoanId={initialLoanId} />;
}

export default function StudentLoanDisputesPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader
        title="Student loan disputes"
        back={{ href: "/student-loans", label: "student loans" }}
      >
        Draft a letter to your servicer about something that looks wrong. You
        review it and send it yourself.
      </PageHeader>
      <Suspense fallback={<LoadingPanel label="Loading your loans..." />}>
        <StudentLoanDisputes />
      </Suspense>
    </div>
  );
}
