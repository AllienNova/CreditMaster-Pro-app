/**
 * Student loans tracked on the account. This is not a lookup of federal loan
 * records: Fynvita has no connection to them.
 */

import { api } from "./client";
import type { ApiResponse } from "./types";

export type LoanType =
  | "federal_direct_subsidized"
  | "federal_direct_unsubsidized"
  | "federal_plus_parent"
  | "federal_plus_grad"
  | "federal_perkins"
  | "private"
  | "consolidated";

export type LoanStatus =
  | "in_repayment"
  | "in_grace"
  | "deferment"
  | "forbearance"
  | "default"
  | "cancelled"
  | "paid_in_full";

export interface StudentLoan {
  /**
   * The key GET /student-loans/[id] takes. The list route does not send it, so
   * a loan from the list cannot be opened until it does.
   */
  id?: string;
  loanId: string;
  /** Free text in the database, so not narrowed to LoanType. */
  loanType: string;
  servicer: string;
  currentBalance: number | null;
  originalPrincipal: number | null;
  interestRate: number | null;
  originationDate: string | null;
  status: string;
}

export interface PortfolioStats {
  loanCount: number;
  totalDebt: number;
  /** Null when no balance is known to weight by: 0 would read as "no interest". */
  weightedInterestRate: number | null;
}

/** Nothing produces this: plan comparison was removed. Kept for index.ts. */
export interface AIStrategyRecommendation {
  id: string;
  name: string;
  type: "standard" | "idr" | "avalanche" | "snowball" | "pslf" | "refinance";
  monthlyPayment: number;
  totalPayments: number;
  totalInterest: number;
  payoffMonths: number;
  description: string;
  pros: string[];
  cons: string[];
  recommended: boolean;
}

export interface CreateLoanInput {
  loanType: LoanType;
  servicer: string;
  originalPrincipal: number;
  currentBalance: number;
  interestRate: number;
  originationDate: string;
  status: LoanStatus;
}

/** The only fields PATCH /student-loans/[id] accepts; it refuses any other. */
export interface UpdateLoanInput {
  currentBalance?: number;
  interestRate?: number;
  status?: string;
  servicer?: string;
}

/** Nothing asks for this: eligibility checks were removed. Kept for index.ts. */
export interface FinancialSituation {
  annualIncome: number;
  filingStatus:
    | "single"
    | "married_filing_jointly"
    | "married_filing_separately"
    | "head_of_household";
  familySize: number;
  state: string;
  employmentType:
    | "public_service"
    | "private_sector"
    | "nonprofit"
    | "self_employed";
}

/** A row of GET /student-loans; amounts can arrive as decimal strings. */
interface LoanRow {
  id?: string;
  loan_id: string;
  loan_type: string;
  servicer_name: string;
  current_balance: number | string | null;
  interest_rate: number | string | null;
  loan_status: string;
  disbursement_date: string | null;
}

interface LoanResult<T> {
  data: T;
  error?: string;
}

const COULD_NOT_LOAD_LOANS = "We could not load your student loans.";
const COULD_NOT_LOAD_LOAN = "We could not load that loan.";
const COULD_NOT_SAVE = "We could not save your changes.";
const COULD_NOT_DELETE = "We could not remove that loan.";
const COULD_NOT_ADD = "We could not add that loan.";

function toAmount(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function toLoan(row: LoanRow): StudentLoan {
  return {
    ...(row.id ? { id: row.id } : {}),
    loanId: row.loan_id,
    loanType: row.loan_type,
    servicer: row.servicer_name,
    currentBalance: toAmount(row.current_balance),
    originalPrincipal: null,
    interestRate: toAmount(row.interest_rate),
    originationDate: row.disbursement_date,
    status: row.loan_status,
  };
}

const failure = (response: ApiResponse<unknown>, fallback: string): string =>
  response.error?.message || fallback;

/** Totals over what is known. A loan with no balance or rate adds neither. */
export function summarizeLoans(loans: readonly StudentLoan[]): PortfolioStats {
  const totalDebt = loans.reduce((sum, l) => sum + (l.currentBalance ?? 0), 0);
  const rated = loans.filter(
    (loan) => loan.interestRate !== null && (loan.currentBalance ?? 0) > 0,
  );
  const ratedDebt = rated.reduce((sum, l) => sum + (l.currentBalance ?? 0), 0);
  const weighted = rated.reduce(
    (sum, l) => sum + (l.currentBalance ?? 0) * (l.interestRate ?? 0),
    0,
  );
  return {
    loanCount: loans.length,
    totalDebt,
    weightedInterestRate: ratedDebt > 0 ? weighted / ratedDebt : null,
  };
}

/** The shared client reports a failure in its result; it does not throw. */
export const studentLoansApi = {
  getLoans: async (): Promise<LoanResult<StudentLoan[]>> => {
    const response = await api.get<{ loans?: LoanRow[] }>("/student-loans");
    if (!response.success || !Array.isArray(response.data?.loans)) {
      return { data: [], error: failure(response, COULD_NOT_LOAD_LOANS) };
    }
    return { data: response.data.loans.map(toLoan) };
  },

  getLoan: async (id: string): Promise<LoanResult<StudentLoan | null>> => {
    const response = await api.get<{ loan?: StudentLoan }>(
      `/student-loans/${id}`,
    );
    return response.success && response.data?.loan
      ? { data: response.data.loan }
      : { data: null, error: failure(response, COULD_NOT_LOAD_LOAN) };
  },

  /** The server has no route for this yet, so it always reports a failure. */
  addLoan: async (
    loan: CreateLoanInput,
  ): Promise<LoanResult<StudentLoan | null>> => {
    const response = await api.post<{ loan?: StudentLoan }>(
      "/student-loans",
      loan,
      { offlineSupport: false },
    );
    return response.success && response.data?.loan
      ? { data: response.data.loan }
      : { data: null, error: failure(response, COULD_NOT_ADD) };
  },

  updateLoan: async (
    id: string,
    changes: UpdateLoanInput,
  ): Promise<LoanResult<StudentLoan | null>> => {
    const response = await api.patch<{ loan?: StudentLoan }>(
      `/student-loans/${id}`,
      changes,
      { offlineSupport: false },
    );
    return response.success && response.data?.loan
      ? { data: response.data.loan }
      : { data: null, error: failure(response, COULD_NOT_SAVE) };
  },

  deleteLoan: async (
    id: string,
  ): Promise<{ success: boolean; error?: string }> => {
    const response = await api.delete(`/student-loans/${id}`, {
      offlineSupport: false,
    });
    return response.success
      ? { success: true }
      : { success: false, error: failure(response, COULD_NOT_DELETE) };
  },
};

export default studentLoansApi;
