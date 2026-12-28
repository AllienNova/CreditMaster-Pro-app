/**
 * What the user's own goal figures work out to. Plain division: no interest or
 * investment return is assumed.
 */

/** Months to save the rest at this pace; null when there is no pace. */
export function monthsToSave(
  remaining: number,
  monthly: number | undefined,
): number | null {
  if (!monthly || monthly <= 0 || remaining <= 0) return null;
  return Math.ceil(remaining / monthly);
}

/** Needed each month to finish by a date; null when it is missing or past. */
export function monthlyNeeded(
  remaining: number,
  targetDate: string | undefined,
  now: Date = new Date(),
): number | null {
  if (!targetDate || remaining <= 0) return null;
  const target = new Date(targetDate);
  const months =
    (target.getUTCFullYear() - now.getUTCFullYear()) * 12 +
    (target.getUTCMonth() - now.getUTCMonth());
  return months > 0 ? remaining / months : null;
}
