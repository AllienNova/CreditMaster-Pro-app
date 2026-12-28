/** The birth date field of onboarding: MM/DD/YYYY, optional, 18 or over. */

const MIN_AGE = 18;
const MAX_AGE = 120;

/** Digits as MM/DD/YYYY: the number keyboard has no slash. */
export function formatBirthDate(typed: string): string {
  const digits = typed.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)]
    .filter(Boolean)
    .join("/");
}

/** What is wrong with a birth date, or null. Blank is allowed. */
export function birthDateProblem(value: string, today = new Date()): string | null {
  if (!value) return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return "Enter your date of birth as MM/DD/YYYY.";

  const [month, day, year] = match.slice(1).map(Number);
  const born = new Date(year, month - 1, day);
  // Date rolls 02/31 over to March: the parts must survive the round trip.
  if (born.getMonth() !== month - 1 || born.getDate() !== day) {
    return "That date does not exist. Check the month and day.";
  }
  const birthdayPassed =
    today.getMonth() > month - 1 ||
    (today.getMonth() === month - 1 && today.getDate() >= day);
  const age = today.getFullYear() - year - (birthdayPassed ? 0 : 1);
  if (age > MAX_AGE) return "Check the year of your date of birth.";
  return age < MIN_AGE ? "You must be at least 18 to use Fynvita." : null;
}
