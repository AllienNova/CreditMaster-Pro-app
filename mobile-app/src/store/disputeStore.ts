/**
 * Fynvita Dispute Store
 * Manages disputes, dispute reasons, and dispute letter generation
 */

import { create } from "zustand";
import { toArray } from "./toArray";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  AiLetterRequest,
  StrategyLetterRequest,
  TemplateLetterRequest,
} from "../services/api/disputes";

import {
  disputeApi,
  disputeLetterApi,
  disputeResourcesApi,
} from "../services/api";
import type {
  Dispute,
  DisputeReason,
  ApiError,
  ApiResponse,
} from "../services/api/types";

/**
 * What came of asking for a letter. `timed_out` is not a failure: the server
 * may have written a letter that never arrived, and charged for it when the
 * letter costs credits. `in_progress` is a request made while another was on
 * its way: nothing was sent, and there is nothing to tell the user.
 */
export type LetterResult = LetterOutcome | { written: false; reason: "in_progress" };

type LetterOutcome =
  | { written: true; letter: string }
  | {
      written: false;
      reason: "profile_incomplete" | "timed_out" | "failed";
      message: string;
    };

const COULD_NOT_LOAD_DISPUTES = "We could not load your disputes.";
const COULD_NOT_LOAD_REASONS = "We could not load the dispute reasons.";
const COULD_NOT_WRITE =
  "We couldn't write your letter. Check your connection and try again.";
const NO_ANSWER_IN_TIME =
  "We didn't hear back in time, so your letter may have been written and charged without reaching you. Check your credits before you try again.";
const NO_ANSWER_FREE = "We didn't hear back in time. Check your connection and try again.";

/** AI and strategy letters cost credits; template letters do not. */
type LetterCost = "credits" | "free";

function letterNotWritten(error: ApiError | undefined, cost: LetterCost): LetterOutcome {
  if (error?.code === "TIMEOUT") {
    const message = cost === "credits" ? NO_ANSWER_IN_TIME : NO_ANSWER_FREE;
    return { written: false, reason: "timed_out", message };
  }
  // A failed answer from the route itself carries its JSON body as `details`.
  const routeError = error?.details?.error;
  const message = typeof routeError === "string" ? routeError : COULD_NOT_WRITE;
  const reason =
    error?.details?.reason === "profile_incomplete" ? "profile_incomplete" : "failed";
  return { written: false, reason, message };
}

interface DisputeState {
  // Disputes
  disputes: Dispute[];
  currentDispute: Dispute | null;
  totalDisputes: number;

  reasons: DisputeReason[];

  // AI Letter Generation
  isGeneratingLetter: boolean;

  // Loading states
  isLoading: boolean;
  isCreating: boolean;
  isSending: boolean;

  // Errors
  error: string | null;

  // Filters
  statusFilter: Dispute["status"] | "all";
  bureauFilter: string | "all";

  // Actions - Disputes
  fetchDisputes: (params?: { page?: number; status?: string }) => Promise<void>;
  fetchDisputeById: (id: string) => Promise<void>;
  createDispute: (
    dispute: Omit<Dispute, "id" | "userId" | "createdAt">,
  ) => Promise<Dispute | null>;
  updateDispute: (id: string, updates: Partial<Dispute>) => Promise<boolean>;
  deleteDispute: (id: string) => Promise<boolean>;
  sendDispute: (id: string) => Promise<boolean>;

  // Actions - Letters (one at a time: each request is guarded by isGeneratingLetter)
  generateAILetter: (request: AiLetterRequest) => Promise<LetterResult>;
  generateStrategyLetter: (request: StrategyLetterRequest) => Promise<LetterResult>;
  generateTemplateLetter: (request: TemplateLetterRequest) => Promise<LetterResult>;

  // Actions - Resources
  fetchReasons: () => Promise<void>;

  // Actions - Filters
  setStatusFilter: (status: Dispute["status"] | "all") => void;
  setBureauFilter: (bureau: string | "all") => void;

  // Actions - Utility
  clearError: () => void;
  resetStore: () => void;

  // Direct setters for hooks
  setDisputes: (disputes: Dispute[]) => void;
}

const initialState = {
  disputes: [],
  currentDispute: null,
  totalDisputes: 0,
  reasons: [],
  isGeneratingLetter: false,
  isLoading: false,
  isCreating: false,
  isSending: false,
  error: null,
  statusFilter: "all" as const,
  bureauFilter: "all" as const,
};

export const useDisputeStore = create<DisputeState>()(
  persist(
    (set, get) => {
      /**
       * One letter request at the time: a second tap can land before the
       * button disables, and a duplicate of a paid letter is charged twice.
       */
      async function writeLetter(
        request: () => Promise<ApiResponse<{ disputeLetter: string }>>,
        cost: LetterCost,
      ): Promise<LetterResult> {
        if (get().isGeneratingLetter) return { written: false, reason: "in_progress" };
        set({ isGeneratingLetter: true, error: null });
        let result: LetterOutcome;
        try {
          const response = await request();
          const letter = response.data?.disputeLetter;
          result =
            response.success && typeof letter === "string" && letter.trim()
              ? { written: true, letter }
              : letterNotWritten(response.error, cost);
        } catch {
          result = { written: false, reason: "failed", message: COULD_NOT_WRITE };
        }
        set(
          result.written
            ? { isGeneratingLetter: false }
            : { error: result.message, isGeneratingLetter: false },
        );
        return result;
      }

      return {
      ...initialState,

      fetchDisputes: async (params) => {
        set({ isLoading: true, error: null });
        try {
          const { statusFilter, bureauFilter } = get();
          const response = await disputeApi.getAll({
            ...params,
            status: statusFilter !== "all" ? statusFilter : undefined,
            bureau: bureauFilter !== "all" ? bureauFilter : undefined,
          });
          if (response.success && response.data) {
            set({
              disputes: toArray(response.data.items),
              totalDisputes: response.data.total,
              isLoading: false,
            });
          } else {
            set({ error: response.error?.message ?? COULD_NOT_LOAD_DISPUTES, isLoading: false });
          }
        } catch (error) {
          set({
            error:
              error instanceof Error
                ? error.message
                : "Failed to fetch disputes",
            isLoading: false,
          });
        }
      },

      // A read starts clean: after a failed read the screen shows the failure,
      // never the copy it held before as if it were current.
      fetchDisputeById: async (id) => {
        set({ isLoading: true, error: null, currentDispute: null });
        try {
          const response = await disputeApi.getById(id);
          if (response.success && response.data) {
            set({ currentDispute: response.data, isLoading: false });
          } else {
            set({ error: response.error?.message, isLoading: false });
          }
        } catch (error) {
          set({
            error:
              error instanceof Error
                ? error.message
                : "Failed to fetch dispute",
            isLoading: false,
          });
        }
      },

      createDispute: async (dispute) => {
        set({ isCreating: true, error: null });
        try {
          const response = await disputeApi.create(dispute);
          if (response.success && response.data) {
            set((state) => ({
              disputes: [response.data!, ...state.disputes],
              totalDisputes: state.totalDisputes + 1,
              isCreating: false,
            }));
            return response.data;
          }
          set({ error: response.error?.message, isCreating: false });
          return null;
        } catch (error) {
          set({
            error:
              error instanceof Error
                ? error.message
                : "Failed to create dispute",
            isCreating: false,
          });
          return null;
        }
      },

      updateDispute: async (id, updates) => {
        try {
          const response = await disputeApi.update(id, updates);
          if (response.success && response.data) {
            set((state) => ({
              disputes: state.disputes.map((d) =>
                d.id === id ? response.data! : d,
              ),
              currentDispute:
                state.currentDispute?.id === id
                  ? response.data
                  : state.currentDispute,
            }));
            return true;
          }
          return false;
        } catch {
          return false;
        }
      },

      deleteDispute: async (id) => {
        try {
          const response = await disputeApi.delete(id);
          if (response.success) {
            set((state) => ({
              disputes: state.disputes.filter((d) => d.id !== id),
              totalDisputes: state.totalDisputes - 1,
              currentDispute:
                state.currentDispute?.id === id ? null : state.currentDispute,
            }));
            return true;
          }
          return false;
        } catch {
          return false;
        }
      },

      sendDispute: async (id) => {
        set({ isSending: true, error: null });
        try {
          const response = await disputeApi.send(id);
          if (response.success && response.data) {
            set((state) => ({
              disputes: state.disputes.map((d) =>
                d.id === id ? response.data! : d,
              ),
              currentDispute:
                state.currentDispute?.id === id
                  ? response.data
                  : state.currentDispute,
              isSending: false,
            }));
            return true;
          }
          set({ error: response.error?.message, isSending: false });
          return false;
        } catch (error) {
          set({
            error:
              error instanceof Error ? error.message : "Failed to send dispute",
            isSending: false,
          });
          return false;
        }
      },

      // Every letter is signed from the profile (ADR-0019, ADR-0020); nothing
      // here sends a name or address, and only an account's last four digits.
      generateAILetter: (request) =>
        writeLetter(() => disputeLetterApi.writeAiLetter(request), "credits"),

      generateStrategyLetter: (request) =>
        writeLetter(() => disputeLetterApi.writeStrategyLetter(request), "credits"),

      generateTemplateLetter: (request) =>
        writeLetter(() => disputeLetterApi.writeTemplateLetter(request), "free"),

      fetchReasons: async () => {
        const response = await disputeResourcesApi.getReasons();
        if (response.success && response.data) {
          set({ reasons: toArray(response.data.reasons) });
        } else {
          set({ error: response.error?.message ?? COULD_NOT_LOAD_REASONS });
        }
      },

      setStatusFilter: (status) => {
        set({ statusFilter: status });
        get().fetchDisputes();
      },

      setBureauFilter: (bureau) => {
        set({ bureauFilter: bureau });
        get().fetchDisputes();
      },

      clearError: () => set({ error: null }),

      resetStore: () => set(initialState),

      setDisputes: (disputes) =>
        set({ disputes, totalDisputes: disputes.length }),
      };
    },
    {
      name: "cpfi-dispute-store",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        reasons: state.reasons,
      }),
    },
  ),
);

// Selectors
export const selectDisputes = (state: DisputeState) => state.disputes;
export const selectDisputesByStatus =
  (status: Dispute["status"]) => (state: DisputeState) =>
    state.disputes.filter((d) => d.status === status);
export const selectActiveDisputes = (state: DisputeState) =>
  state.disputes.filter((d) =>
    ["pending", "in_progress", "under_review"].includes(d.status),
  );
export const selectResolvedDisputes = (state: DisputeState) =>
  state.disputes.filter((d) => d.status === "resolved");
export const selectDisputeStats = (state: DisputeState) => ({
  total: state.totalDisputes,
  pending: state.disputes.filter((d) => d.status === "pending").length,
  inProgress: state.disputes.filter((d) => d.status === "in_progress").length,
  resolved: state.disputes.filter((d) => d.status === "resolved").length,
  rejected: state.disputes.filter((d) => d.status === "rejected").length,
});
