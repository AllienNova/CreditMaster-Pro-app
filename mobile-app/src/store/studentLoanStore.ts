/**
 * Fynvita Student Loan Store
 * The loans tracked on the account. It decides no eligibility and compares no plans.
 */

import { create } from "zustand";
import { toArray } from "./toArray";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  studentLoansApi,
  summarizeLoans,
  StudentLoan,
  PortfolioStats,
  AIStrategyRecommendation,
  CreateLoanInput,
  UpdateLoanInput,
  FinancialSituation,
  LoanStatus,
  LoanType,
} from "../services/api/studentLoans";

// Re-export types for convenience
export type {
  StudentLoan,
  PortfolioStats,
  AIStrategyRecommendation,
  CreateLoanInput,
  UpdateLoanInput,
  FinancialSituation,
  LoanStatus,
  LoanType,
};

interface StudentLoanState {
  // State
  loans: StudentLoan[];
  selectedLoan: StudentLoan | null;
  portfolioStats: PortfolioStats | null;

  // Loading states
  isLoadingLoans: boolean;
  isLoadingStats: boolean;
  isAddingLoan: boolean;
  isUpdatingLoan: boolean;
  isDeletingLoan: boolean;

  // Error
  error: string | null;

  // Actions - Loans
  fetchLoans: () => Promise<void>;
  fetchLoan: (id: string) => Promise<StudentLoan | null>;
  addLoan: (loan: CreateLoanInput) => Promise<StudentLoan | null>;
  updateLoan: (
    id: string,
    data: UpdateLoanInput,
  ) => Promise<StudentLoan | null>;
  deleteLoan: (id: string) => Promise<boolean>;
  selectLoan: (loan: StudentLoan | null) => void;

  // Actions - Analysis
  analyzePortfolio: () => Promise<PortfolioStats | null>;

  // Utility
  clearError: () => void;
  resetStore: () => void;
  refreshAll: () => Promise<void>;
}

const initialState = {
  loans: [] as StudentLoan[],
  selectedLoan: null as StudentLoan | null,
  portfolioStats: null as PortfolioStats | null,
  isLoadingLoans: false,
  isLoadingStats: false,
  isAddingLoan: false,
  isUpdatingLoan: false,
  isDeletingLoan: false,
  error: null as string | null,
};

export const useStudentLoanStore = create<StudentLoanState>()(
  persist(
    (set, get) => ({
      ...initialState,

      // Fetch all loans
      fetchLoans: async () => {
        set({ isLoadingLoans: true, error: null });
        try {
          const response = await studentLoansApi.getLoans();
          if (response.error) {
            set({ error: response.error, isLoadingLoans: false });
          } else {
            set({ loans: toArray(response.data), isLoadingLoans: false });
          }
        } catch (error) {
          set({
            error:
              error instanceof Error ? error.message : "Failed to fetch loans",
            isLoadingLoans: false,
          });
        }
      },

      // Fetch single loan
      fetchLoan: async (id: string) => {
        set({ isLoadingLoans: true, error: null });
        try {
          const response = await studentLoansApi.getLoan(id);
          if (response.error || !response.data) {
            set({
              error: response.error || "Loan not found",
              isLoadingLoans: false,
            });
            return null;
          }
          set({ selectedLoan: response.data, isLoadingLoans: false });
          return response.data;
        } catch (error) {
          set({
            error:
              error instanceof Error ? error.message : "Failed to fetch loan",
            isLoadingLoans: false,
          });
          return null;
        }
      },

      // Add new loan
      addLoan: async (loan: CreateLoanInput) => {
        set({ isAddingLoan: true, error: null });
        try {
          const response = await studentLoansApi.addLoan(loan);
          if (response.error || !response.data) {
            set({
              error: response.error || "Failed to add loan",
              isAddingLoan: false,
            });
            return null;
          }
          // Add to local state
          set((state) => ({
            loans: [...state.loans, response.data!],
            isAddingLoan: false,
          }));
          return response.data;
        } catch (error) {
          set({
            error:
              error instanceof Error ? error.message : "Failed to add loan",
            isAddingLoan: false,
          });
          return null;
        }
      },

      // Update loan
      updateLoan: async (id: string, data: UpdateLoanInput) => {
        set({ isUpdatingLoan: true, error: null });
        try {
          const response = await studentLoansApi.updateLoan(id, data);
          if (response.error || !response.data) {
            set({
              error: response.error || "Failed to update loan",
              isUpdatingLoan: false,
            });
            return null;
          }
          // Update in local state
          set((state) => ({
            loans: state.loans.map((l) => (l.id === id ? response.data! : l)),
            selectedLoan:
              state.selectedLoan?.id === id
                ? response.data
                : state.selectedLoan,
            isUpdatingLoan: false,
          }));
          return response.data;
        } catch (error) {
          set({
            error:
              error instanceof Error ? error.message : "Failed to update loan",
            isUpdatingLoan: false,
          });
          return null;
        }
      },

      // Delete loan
      deleteLoan: async (id: string) => {
        set({ isDeletingLoan: true, error: null });
        try {
          const response = await studentLoansApi.deleteLoan(id);
          if (!response.success) {
            set({
              error: response.error || "Failed to delete loan",
              isDeletingLoan: false,
            });
            return false;
          }
          // Remove from local state
          set((state) => ({
            loans: state.loans.filter((l) => l.id !== id),
            selectedLoan:
              state.selectedLoan?.id === id ? null : state.selectedLoan,
            isDeletingLoan: false,
          }));
          return true;
        } catch (error) {
          set({
            error:
              error instanceof Error ? error.message : "Failed to delete loan",
            isDeletingLoan: false,
          });
          return false;
        }
      },

      // Select loan
      selectLoan: (loan: StudentLoan | null) => {
        set({ selectedLoan: loan });
      },

      // Analyze portfolio
      analyzePortfolio: async () => {
        const { loans } = get();
        if (loans.length === 0) {
          set({ portfolioStats: null });
          return null;
        }

        const portfolioStats = summarizeLoans(loans);
        set({ portfolioStats });
        return portfolioStats;
      },

      // Clear error
      clearError: () => set({ error: null }),

      // Reset store
      resetStore: () => set(initialState),

      // Refresh all data
      refreshAll: async () => {
        const { fetchLoans, analyzePortfolio } = get();
        await fetchLoans();
        await analyzePortfolio();
      },
    }),
    {
      name: "cpfi-student-loan-store",
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      // Version 0 kept an income form, generated strategies and loans in the
      // wrong shape on the device. None of it is carried over; loans reload.
      migrate: () => ({ loans: [], portfolioStats: null }),
      partialize: (state) => ({
        loans: state.loans,
        portfolioStats: state.portfolioStats,
      }),
    },
  ),
);

// Selectors
export const selectLoans = (state: StudentLoanState) => state.loans;
export const selectSelectedLoan = (state: StudentLoanState) =>
  state.selectedLoan;
export const selectPortfolioStats = (state: StudentLoanState) =>
  state.portfolioStats;
// Computed selectors
export const selectTotalDebt = (state: StudentLoanState) =>
  summarizeLoans(state.loans).totalDebt;

/** Null when no balance is known to weight the rates by. */
export const selectAverageInterestRate = (state: StudentLoanState) =>
  summarizeLoans(state.loans).weightedInterestRate;

/** The server holds no monthly payment for a student loan. */
export const selectTotalMonthlyPayment = (_state: StudentLoanState) => null;

export const selectLoansByType =
  (type: LoanType) => (state: StudentLoanState) =>
    state.loans.filter((loan) => loan.loanType === type);

export const selectLoansByStatus =
  (status: LoanStatus) => (state: StudentLoanState) =>
    state.loans.filter((loan) => loan.status === status);

export const selectFederalLoans = (state: StudentLoanState) =>
  state.loans.filter((loan) => loan.loanType !== "private");

export const selectPrivateLoans = (state: StudentLoanState) =>
  state.loans.filter((loan) => loan.loanType === "private");

export const selectLoansInRepayment = (state: StudentLoanState) =>
  state.loans.filter((loan) => loan.status === "in_repayment");

export const selectHighestInterestLoan = (state: StudentLoanState) =>
  state.loans
    .filter((loan) => loan.interestRate !== null)
    .sort((a, b) => (b.interestRate ?? 0) - (a.interestRate ?? 0))[0] ?? null;

export const selectSmallestBalanceLoan = (state: StudentLoanState) =>
  state.loans
    .filter((loan) => loan.currentBalance !== null)
    .sort((a, b) => (a.currentBalance ?? 0) - (b.currentBalance ?? 0))[0] ??
  null;

const NO_LOANS: StudentLoan[] = [];
const NO_STRATEGIES: AIStrategyRecommendation[] = [];

// Fynvita decides no eligibility and compares no plans. store/index.ts still
// exports these names; delete them here once it stops.
export const selectPSLFEligibleLoans = (_state: StudentLoanState) => NO_LOANS;
export const selectIDREligibleLoans = selectPSLFEligibleLoans;
export const selectStrategies = (_state: StudentLoanState) => NO_STRATEGIES;
export const selectSelectedStrategy = (_state: StudentLoanState) => null;
export const selectRecommendedStrategy = selectSelectedStrategy;
export const selectFinancialSituation = selectSelectedStrategy;
export const selectEligibilityResults = selectSelectedStrategy;

export const selectIsLoading = (state: StudentLoanState) =>
  state.isLoadingLoans ||
  state.isLoadingStats ||
  state.isAddingLoan ||
  state.isUpdatingLoan ||
  state.isDeletingLoan;

export const selectError = (state: StudentLoanState) => state.error;
