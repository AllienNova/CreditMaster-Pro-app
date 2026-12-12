/**
 * The longest text POST /api/disputes/generate accepts for an AI-written
 * dispute letter (ADR-0019). The route refuses anything longer; the forms
 * stop the user at the same length so a refusal is never the first they hear.
 */
export const AI_LETTER_LIMITS = {
  itemDescription: 1000,
  itemType: 60,
  reason: 2000,
  additionalContext: 2000,
} as const;
