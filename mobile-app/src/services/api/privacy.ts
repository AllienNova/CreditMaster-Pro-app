/**
 * Consent ledger (GET/POST /api/privacy/consent). Rows come back newest
 * first; the first row per type is the user's current choice.
 */
import { api } from "./client";

export type ConsentType = "data_sharing" | "analytics" | "marketing" | "ai_processing";

export interface ConsentRow {
  consentType: ConsentType;
  granted: boolean;
  timestamp: string;
}

export type ConsentState = Record<ConsentType, boolean>;

export const DEFAULT_CONSENTS: ConsentState = {
  data_sharing: false,
  analytics: false,
  marketing: false,
  ai_processing: false,
};

export function currentConsents(rows: ConsentRow[]): ConsentState {
  const out: ConsentState = { ...DEFAULT_CONSENTS };
  const seen = new Set<ConsentType>();
  for (const row of rows) {
    if (!seen.has(row.consentType) && row.consentType in out) {
      out[row.consentType] = row.granted;
      seen.add(row.consentType);
    }
  }
  return out;
}

export const privacyApi = {
  getConsents: () => api.get<{ consents: ConsentRow[] }>("/privacy/consent"),
  setConsent: (consentType: ConsentType, granted: boolean) =>
    api.post<{ consentType: ConsentType; granted: boolean }>(
      "/privacy/consent",
      { consentType, granted },
      // Never queue a consent change for later: the screen tells the user it
      // was not saved, and a delayed replay would record a grant they saw
      // rolled back.
      { offlineSupport: false },
    ),
};

export default privacyApi;
