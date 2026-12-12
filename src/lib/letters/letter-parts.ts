/**
 * The parts of a letter Fynvita composes around a body the model wrote, shared
 * by every letter kind (ADR-0019): the check a body must pass, the account
 * digits a reference line may carry, and the letter's date.
 *
 * Pure functions with no server-only imports, so forms use the same date rule
 * the routes enforce.
 */

import { hasPII } from "@/lib/security/input-validation";

// Any square bracket or brace, closed or not, opens a blank to fill in, and so
// do three underscores. Angle brackets count only closed within a line, since a
// body can compare amounts.
const PLACEHOLDER = /[[{]|<[^>\n]*>|_{3,}/;
const GREETING =
  /^\s*(?:dear|to whom it may concern|hello|hi|greetings|good (?:morning|afternoon|evening|day))\b/im;
// The two salutations nothing else reads like, after a sentence on the same
// line. Case matters: "my dear friend" is part of a sentence.
const INLINE_SALUTATION = /[.!?][ \t]+(?:Dear[ \t]+\p{Lu}|To whom it may concern)/u;
const CLOSING =
  "sincerely(?: yours)?|respectfully(?: yours)?|(?:very )?truly yours|yours(?: (?:truly|sincerely|faithfully))?|faithfully(?: yours)?|cordially(?: yours)?|regards|best(?: regards| wishes)?|kind regards|warm(?:est)? regards|warmly|with (?:gratitude|appreciation|thanks)|all the best|cheers|many thanks";
// A closing alone on its line, with its comma or a full stop. "Thank you." is a
// sentence a body can end on; "Thank you," is a sign-off.
const SIGN_OFF_LINE = new RegExp(
  `^[ \\t]*(?:(?:${CLOSING})[ \\t]*[,.!]?|(?:thank you|thanks)[ \\t]*,?)[ \\t]*$`,
  "im",
);
// A closing with a name after it on the same line, a mark between or none:
// "Sincerely, Customer", "Sincerely - Ada", "Sincerely Customer".
const SIGNED_LINE = new RegExp(
  `^[ \\t]*(${CLOSING})(?:[ \\t]*([,–—-])[ \\t]*|[ \\t]+)(\\S(?:.*\\S)?)[ \\t]*$`,
  "gim",
);
const NAME_ONLY = /^\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){0,3}$/u;
const REFERENCE_LINE = /^[ \t]*(?:re|ref|reference|regarding|subject)[ \t]*(?::|[-–—][ \t])/im;

/**
 * Why a body cannot go into the letter, or null when it can. Each of these
 * would print twice or print as a blank to fill in; the letter is refused
 * rather than handed to the user.
 */
export function findBodyProblem(body: string): string | null {
  if (PLACEHOLDER.test(body)) return "it contains a placeholder";
  if (GREETING.test(body) || INLINE_SALUTATION.test(body)) return "it carries its own greeting";
  if (SIGN_OFF_LINE.test(body) || hasSignedLine(body)) return "it signs itself off";
  if (REFERENCE_LINE.test(body)) return "it carries its own reference line";
  return null;
}

/**
 * "Respectfully, I ask that you…" opens a sentence; "Respectfully, Ada Lovelace"
 * signs. "Best" with no mark after it opens names too ("Best Buy"), so it signs
 * only with one: "Best, Jo".
 */
function hasSignedLine(body: string): boolean {
  return [...body.matchAll(SIGNED_LINE)].some(
    ([, closing, mark, name]) =>
      NAME_ONLY.test(name) && (mark !== undefined || closing.toLowerCase() !== "best"),
  );
}

/** The name a letter is signed with, and its return address. */
export interface SenderIdentity {
  fullName: string;
  address: string;
}

/** Text the user typed for the model, with the words that name the field to them. */
export interface ModelTextField {
  label: string;
  value: string | undefined;
}

// Numbers that identify nothing, taken out before digits are counted: dollar
// amounts ($1,250,000.00), dates that name a day (2024-03-15, 03/15/2024,
// 10-15-2024, 10.15.24) and year ranges (2023-2024). Digits glued to more
// digits are not set aside: 99-2024-03-15 is one number, 9999-99-99 no date.
const ALONE_BEFORE = "(?<!\\d[-./]?)";
const ALONE_AFTER = "(?![-./]?\\d)";
const MONTH = "(?:0?[1-9]|1[0-2])";
const DAY = "(?:0?[1-9]|[12]\\d|3[01])";
const YEAR = "(?:19|20)\\d{2}";
const NOT_AN_IDENTIFIER = new RegExp(
  [
    "\\$[ \\t]?\\d[\\d,]*(?:\\.\\d{1,2})?",
    `${ALONE_BEFORE}${YEAR}-${MONTH}-${DAY}${ALONE_AFTER}`,
    `${ALONE_BEFORE}${MONTH}([-./])${DAY}\\1(?:${YEAR}|\\d{2})${ALONE_AFTER}`,
    `${ALONE_BEFORE}${YEAR}[ \\t]?[-–][ \\t]?(?:19|20)?\\d{2}${ALONE_AFTER}`,
  ].join("|"),
  "g",
);
// Digits, in any script, in groups that spaces, dots, dashes, slashes or
// brackets hold together: 555-1234, 12-34567-89, 41 11 11 11 11 11 41 11.
const DIGIT_RUN = /\p{Nd}+(?:[ \t.()/-]+\p{Nd}+)*/gu;
// A local phone number has seven digits; account and card numbers have more.
// Six stays under it: "125000", "30 60 90 days".
const MOST_DIGITS = 6;
// Five or more digits named as an account, grouped as any digits are: "Account
// 123456", "card no. 12345", "account (12345)", "account 12/3456". "account
// ending in 4821" names no number after the word. What may stand between the
// word and the digits is one character class, never two side by side, so a
// field of spaces cannot make the match backtrack.
const ACCOUNT_WORD = "\\b(?:account|acct|card|loan|member|policy)\\b";
const ACCOUNT_DIGITS = "(\\p{Nd}+(?:[ \\t.()/-]+\\p{Nd}+)*)";
const ACCOUNT_DIGITS_MIN = 5;
// Marked as a number, its digits are an account whatever their shape: "Account
// number 2024-03-15", "Card #2024-03-15". Read before dates are set aside.
const MARKED_ACCOUNT = new RegExp(
  `${ACCOUNT_WORD}[ \\t.]*(?:(?:number|num|no)\\b|#)[ \\t.:#(]*${ACCOUNT_DIGITS}`,
  "giu",
);
// Unmarked, they are one unless they are a date or an amount, which are set
// aside first: "Account opened 2024-03-15" passes, "Account 9999-99-99" does not.
const NAMED_ACCOUNT = new RegExp(
  `${ACCOUNT_WORD}[ \\t.:#(]*(?:(?:number|num|no)\\b[ \\t.:#(]*)?${ACCOUNT_DIGITS}`,
  "giu",
);

const HOLDS_NUMBER =
  "contains a long number, such as an account or phone number, or an email address. Take it out: they are not sent to the AI that writes your letter.";
const HOLDS_NAME =
  "contains your name. Take it out: your letter is signed with the name in your profile, which is not sent to the AI that writes it.";
const HOLDS_ADDRESS =
  "contains your address. Take it out: your letter's return address is the one in your profile, which is not sent to the AI that writes it.";

/**
 * The 400 message for the first field that would tell the model who the user
 * is or which account the letter is about; null when every field can be sent
 * (ADR-0019). Refused rather than masked: a mask the model repeats is a body
 * `findBodyProblem` turns down, which the user cannot see the reason for.
 */
export function findIdentifyingText(
  fields: ModelTextField[],
  sender: SenderIdentity,
): string | null {
  // Full-width letters and digits read as the ones they stand for (NFKC).
  const names = namePatterns(sender.fullName.normalize("NFKC"));
  const addressParts = addressPatterns(sender.address.normalize("NFKC"));
  for (const { label, value } of fields) {
    if (!value) continue;
    const plain = value.normalize("NFKC");
    if (holdsLongNumber(plain) || hasPII(plain)) return `${label} ${HOLDS_NUMBER}`;
    const text = withoutAcronymDots(plain);
    if (names.some((name) => name.test(text))) return `${label} ${HOLDS_NAME}`;
    const postal = postalForm(text);
    if (addressParts.some((part) => part.test(postal))) return `${label} ${HOLDS_ADDRESS}`;
  }
  return null;
}

function holdsLongNumber(value: string): boolean {
  if (namesAccount(value, MARKED_ACCOUNT)) return true;
  const counted = value.replace(NOT_AN_IDENTIFIER, " ");
  const runs = counted.match(DIGIT_RUN) ?? [];
  return runs.some((run) => digitCount(run) > MOST_DIGITS) || namesAccount(counted, NAMED_ACCOUNT);
}

function namesAccount(text: string, pattern: RegExp): boolean {
  return [...text.matchAll(pattern)].some(([, digits]) => digitCount(digits) >= ACCOUNT_DIGITS_MIN);
}

function digitCount(text: string): number {
  return text.replace(/\P{Nd}/gu, "").length;
}

// Street suffixes, unit words and directions compare in the abbreviation USPS
// Publication 28 gives them (appendices C1 and C2, section 233), in the profile
// and in the text alike: "123 Main Street" is "123 Main St".
const POSTAL: Readonly<Record<string, string>> = {
  street: "st", avenue: "ave", road: "rd", boulevard: "blvd", drive: "dr", lane: "ln",
  court: "ct", place: "pl", circle: "cir", terrace: "ter", parkway: "pkwy", highway: "hwy",
  expressway: "expy", square: "sq", trail: "trl",
  apartment: "apt", building: "bldg", floor: "fl", room: "rm", suite: "ste", department: "dept", space: "spc",
  north: "n", south: "s", east: "e", west: "w",
  northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw",
};

function postalWord(word: string): string {
  return POSTAL[word.toLowerCase()] ?? word;
}

function postalForm(text: string): string {
  return text.replace(/[\p{L}\p{N}]+/gu, postalWord);
}

// "P.O." is written "PO" as often: the dots of single-letter abbreviations go.
const ACRONYM_DOT = /(?<=(?:^|[^\p{L}])\p{L})\.(?=\p{L}(?!\p{L}))/gu;

function withoutAcronymDots(text: string): string {
  return text.replace(ACRONYM_DOT, "");
}

/** The runs of letters and digits in text: "12 Analytical Row, Apt #3" is 12, Analytical, Row, Apt, 3. */
function wordsOf(text: string): string[] {
  return withoutAcronymDots(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * Words in order, in any case, with anything but letters and digits between
 * them, never inside a longer word or number. Words and what separates them
 * share no character, so a match never backtracks over the text.
 */
function phrase(words: string[]): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "iu");
}

/**
 * The full name, and any two of its words next to each other in either order:
 * "Ada Lovelace" and "Lovelace, Ada" for "Ada Q. Lovelace". One word alone is
 * let through, since names share words with ordinary text (Price, Young, Bill).
 */
function namePatterns(fullName: string): RegExp[] {
  const words = wordsOf(fullName);
  if (words.length === 0) return [];
  const named = words.filter((word) => word.length > 1);
  const pairs = named.flatMap((first, i) =>
    named.filter((_, j) => j !== i).map((second) => phrase([first, second])),
  );
  return [phrase(words), ...pairs];
}

/**
 * Each part of the address (a line, or a comma-separated piece of one) that
 * places someone: a street line, a PO box, an apartment. A city alone or a
 * state and ZIP code says little on its own and is left to pass. A part that
 * starts with a house number also matches by its first three words, which
 * finds the street in an address saved on one line without commas.
 */
function addressPatterns(address: string): RegExp[] {
  return address
    .split(/[\n,]/)
    .map(wordsOf)
    .filter(placesSomeone)
    .map((words) => words.map(postalWord))
    .flatMap((words) =>
      /^\d/.test(words[0]) && words.length > 3 ? [phrase(words), phrase(words.slice(0, 3))] : [phrase(words)],
    );
}

/** A number and a word of three letters or more, or a house number with two words after it ("100 E 5th St"). */
function placesSomeone(words: string[]): boolean {
  const numbered = words.some((word) => /\d/.test(word)) && words.some((word) => /\p{L}{3,}/u.test(word));
  return numbered || (words.length >= 3 && /^\d/.test(words[0]));
}

/** The last four digits of an account number, masked or not; null with fewer. */
export function lastFourDigits(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : null;
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_MS = 3_600_000;

/** A YYYY-MM-DD that names a real day. */
export function isCalendarDate(value: string): boolean {
  if (!CALENDAR_DATE.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

export function todayInUtc(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** The user's own calendar day: a server in UTC would date an evening letter tomorrow. */
export function localCalendarDate(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Whether `value` is a date in use somewhere at `now`. Local dates run from
 * UTC-12 to UTC+14, so the client's own "today" falls in that window and a
 * date outside it is not today anywhere.
 */
export function isLetterDate(value: string, now: Date): boolean {
  if (!isCalendarDate(value)) return false;
  const earliest = todayInUtc(new Date(now.getTime() - 12 * HOUR_MS));
  const latest = todayInUtc(new Date(now.getTime() + 14 * HOUR_MS));
  return value >= earliest && value <= latest;
}

/** "2024-06-15" as "June 15, 2024", on the day it names in every time zone. */
export function formatCalendarDate(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}
