/**
 * Who may use the Gemini tools, decided in one place for every route.
 *
 * These tools send what the user types, uploads and says to Google, and cost
 * money per call. They are off until the owner turns them on, and then need the
 * user's own "AI processing" consent.
 */

import { NextRequest, NextResponse } from "next/server";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { GeminiConfigurationError } from "@/lib/ai/gemini-intelligence-service";
import { InteractionOwnershipError } from "@/lib/ai/interaction-handle";
import { createRateLimitedResponse } from "@/lib/api/rate-limit-headers";
import { consentService } from "@/lib/compliance/gdpr-ccpa";
import { isFlagEnabledFailClosed } from "@/lib/flags";
import { logger } from "@/lib/monitoring/logger";
import { RedisRateLimiter } from "@/lib/security/redis-rate-limiting";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Stand-ins for metered pricing, which is not decided: they bound what one user can cost. */
const CALLS_PER_MINUTE = 6;
const CALLS_PER_DAY = 60;

export const geminiMinuteLimiter = new RedisRateLimiter(
  { windowMs: MINUTE_MS, maxRequests: CALLS_PER_MINUTE },
  "gemini-minute",
);
export const geminiDayLimiter = new RedisRateLimiter(
  { windowMs: DAY_MS, maxRequests: CALLS_PER_DAY },
  "gemini-day",
);

/** What a route needs beyond the tools being on. */
export type GeminiNeed = "documents" | "vault";

export interface GeminiAvailability {
  tools: boolean;
  /** Uploaded statements, letters and tax forms: also held by the tax-document gate. */
  documents: boolean;
  vault: boolean;
  consent: boolean;
}

export async function geminiAvailability(userId: string): Promise<GeminiAvailability> {
  if (!(await isFlagEnabledFailClosed("gemini_tools"))) {
    return { tools: false, documents: false, vault: false, consent: false };
  }
  const [documents, vault, consent] = await Promise.all([
    isFlagEnabledFailClosed("tax_doc_extraction"),
    isFlagEnabledFailClosed("gemini_evidence_vault"),
    hasAiConsent(userId),
  ]);
  return { tools: true, documents, vault, consent };
}

async function hasAiConsent(userId: string): Promise<boolean> {
  try {
    return await consentService.hasConsent(userId, "ai_processing");
  } catch (error) {
    logger.error("AI consent could not be read; treating as not given", asError(error));
    return false;
  }
}

export function geminiNotAvailable(): NextResponse {
  return NextResponse.json(
    { success: false, code: "not_available", error: "This tool isn't available yet." },
    { status: 404 },
  );
}

function consentRequired(): NextResponse {
  return NextResponse.json(
    {
      success: false,
      code: "consent_required",
      error: "Turn on AI processing in Privacy settings to use this tool.",
    },
    { status: 403 },
  );
}

/** The refusal for this route, or null when the call may go ahead. */
function refusal(available: GeminiAvailability, need?: GeminiNeed): NextResponse | null {
  if (!available.tools || (need && !available[need])) return geminiNotAvailable();
  if (!available.consent) return consentRequired();
  return null;
}

async function overLimit(userId: string): Promise<NextResponse | null> {
  const minute = await geminiMinuteLimiter.check(userId);
  if (!minute.allowed) return createRateLimitedResponse(minute, CALLS_PER_MINUTE);
  const day = await geminiDayLimiter.check(userId);
  if (!day.allowed) {
    return createRateLimitedResponse(day, CALLS_PER_DAY, "You've reached today's limit for AI tools.");
  }
  return null;
}

const asError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

function failure(error: unknown, message: string): NextResponse {
  if (error instanceof InteractionOwnershipError) {
    return NextResponse.json({ success: false, error: error.message }, { status: 404 });
  }
  if (error instanceof GeminiConfigurationError) {
    logger.error("Gemini is switched on but has no API key", error);
    return NextResponse.json(
      { success: false, error: "AI tools are temporarily unavailable." },
      { status: 503 },
    );
  }
  logger.error("Gemini request failed", asError(error));
  return NextResponse.json({ success: false, error: message }, { status: 502 });
}

interface GeminiRouteOptions {
  need?: GeminiNeed;
  /** False for reads that call no model. */
  metered?: boolean;
  /** What the user is told when the provider fails; its own message is only logged. */
  failureMessage: string;
}

type GeminiHandler = (
  request: NextRequest,
  user: AuthedUser,
  available: GeminiAvailability,
) => Promise<NextResponse>;

/** Goes inside withAuth, which supplies the user: withAuth(withGemini(options, handler)). */
export function withGemini(options: GeminiRouteOptions, handler: GeminiHandler) {
  return async (request: NextRequest, user: AuthedUser): Promise<NextResponse> => {
    try {
      const available = await geminiAvailability(user.id);
      const refused = refusal(available, options.need);
      if (refused) return refused;
      const limited = options.metered === false ? null : await overLimit(user.id);
      return limited ?? (await handler(request, user, available));
    } catch (error) {
      return failure(error, options.failureMessage);
    }
  };
}
