import type { ApiError } from "../../services/api/types";

/** Why nothing was written, and whether the profile is what is missing. */
export interface WriteFailure {
  message: string;
  needsProfile: boolean;
}

/**
 * The server explains a refused request (400) and an incomplete profile (422).
 * Any other failure gets the screen's own sentence.
 */
export function writeFailure(
  error: ApiError | undefined,
  fallback: string,
): WriteFailure {
  const explanation = error?.details?.error;
  const isExplained = error?.code === "HTTP_400" || error?.code === "HTTP_422";
  return {
    message:
      isExplained && typeof explanation === "string" ? explanation : fallback,
    needsProfile: error?.details?.reason === "profile_incomplete",
  };
}
