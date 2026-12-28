/** Turning a model's reply into data we can show: strict parsing and account-number masking. */

/**
 * Card and account numbers: 12 to 19 digits in a row, or in the usual card
 * groupings. Looser spacing would also swallow neighbouring dates.
 */
const LONG_NUMBER =
	/(?<![\d.])(?:\d{12,19}|\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}|\d{4}([ -])\d{6}\2\d{5})(?!\d)/g;

/** Models are asked to mask account numbers but do not always, so it is also done here. */
export function maskAccountNumbers(text: string): string {
	return text.replace(LONG_NUMBER, (match) => `••••${lastFourDigits(match)}`);
}

export const maskedOrNull = (value: string | null | undefined): string | null =>
	value ? maskAccountNumbers(value) : null;

/** The strings in a model-supplied list, masked; anything else in it is dropped. */
export const maskedTextList = (value: unknown): string[] =>
	Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string").map(maskAccountNumbers)
		: [];

export function lastFourDigits(value: unknown): string | null {
	const digits = String(value ?? "").replace(/\D/g, "");
	return digits ? digits.slice(-4) : null;
}

/** Throws rather than substituting a default, so a failed read is never shown as a result. */
export function parseModelJson<T>(raw: string | undefined, what: string): T {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw ?? "");
	} catch {
		throw new Error(`The model did not return valid JSON for the ${what}`);
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new Error(`The model did not return an object for the ${what}`);
	}
	return parsed as T;
}
