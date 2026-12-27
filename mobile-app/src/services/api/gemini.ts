/**
 * Fynvita Mobile Gemini 4 Intelligence API Client
 *
 * Connects mobile screens to the authenticated Next.js Gemini 4 endpoints:
 * - Which tools are switched on (`/ai/gemini/status`)
 * - Multimodal Document Extraction + Decision 1 Triage (`/ai/gemini/analyze-document`)
 * - Grounded Google Search & Deep Research (`/ai/gemini/research`, `/ai/gemini/research/:id`)
 */

import { api } from "./client";
import type { ApiResponse } from "./types";

export interface GeminiAvailability {
  tools: boolean;
  documents: boolean;
  vault: boolean;
  consent: boolean;
}

export interface DocumentTriageResult {
  documentCategory: string;
  categoryConfidence: number;
  containsBillingOrReportingError: { probability: number; confidence: number };
  fcraDisputeViable: { probability: number; confidence: number };
  taxDeductibleCandidate: { probability: number; confidence: number };
  urgencyLevel: { score: number; confidence: number };
}

export interface DocumentAnalysisData {
  extraction: {
    summary: string;
    issuerOrMerchant: string | null;
    documentDate: string | null;
    dueDate: string | null;
    totalAmount: string | null;
    aprPercent: string | null;
    accountLast4: string | null;
    lineItems: Array<{ label: string; amount: string | null }>;
    potentialIssues: string[];
    recommendedNextStep: string;
    educationalDisclaimer: string;
  };
  triage: DocumentTriageResult | null;
  triageWarning?: string;
  routedActions: Array<{
    id: string;
    label: string;
    reason: string;
    href: string;
    priority: "high" | "medium" | "review";
  }>;
}

export interface GroundedResearchData {
  mode: "grounded" | "deep";
  interactionId: string;
  answer?: string;
  report?: string | null;
  status?: string;
  citations: Array<{ title: string; url: string }>;
  disclaimer?: string;
}

export const geminiApi = {
  getAvailability: (): Promise<ApiResponse<GeminiAvailability>> =>
    api.get<GeminiAvailability>("/ai/gemini/status"),

  analyzeDocument: (params: {
    mimeType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
    base64Data: string;
    fileName?: string;
    userGoal?: string;
  }): Promise<ApiResponse<DocumentAnalysisData>> =>
    api.post<DocumentAnalysisData>("/ai/gemini/analyze-document", params),

  runResearch: (params: {
    query: string;
    mode?: "grounded" | "deep";
    previousInteractionId?: string;
    focusArea?: string;
  }): Promise<ApiResponse<GroundedResearchData>> =>
    api.post<GroundedResearchData>("/ai/gemini/research", params),

  getDeepResearchStatus: (
    interactionId: string,
  ): Promise<ApiResponse<GroundedResearchData>> =>
    api.get<GroundedResearchData>(
      `/ai/gemini/research/${encodeURIComponent(interactionId)}`,
    ),
};

export default geminiApi;
