/**
 * Credit builder records the person keeps themselves: the freezes they have
 * reported, and the accounts recorded as opened by someone else.
 */

import { api } from "./client";

export type FreezeBureau = "experian" | "equifax" | "transunion";
export type FreezeStatus = "frozen" | "unfrozen" | "unknown";

export interface BureauFreeze {
  id: FreezeBureau;
  freezeStatus: FreezeStatus;
  confirmationNumber?: string;
  lastUpdated?: string;
}

export interface ReportedFraudAccount {
  id: string;
  type: string;
  creditor: string;
  amountOwed?: number;
  status: string;
}

const FREEZE_PATH = "/credit-builder/freeze-status";

export const creditFreezeApi = {
  getStatus: () => api.get<{ bureaus: BureauFreeze[] }>(FREEZE_PATH),

  /**
   * Records what the person did at the bureau. Nothing is sent to a bureau.
   * Not queued offline: "saved" has to mean the server has it.
   */
  record: (record: {
    bureau: FreezeBureau;
    status: "frozen" | "unfrozen";
    confirmationNumber?: string;
  }) =>
    api.put<{ status: FreezeStatus; reportedAt: string }>(FREEZE_PATH, record, {
      offlineSupport: false,
    }),
};

export const identityTheftApi = {
  getReportedAccounts: () =>
    api.get<{ accounts: ReportedFraudAccount[] }>(
      "/credit-builder/identity-theft/accounts",
    ),
};
