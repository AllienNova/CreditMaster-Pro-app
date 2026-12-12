/**
 * What a user tells a strategy or template letter (ADR-0020). Each letter
 * declares its inputs, and a request fills those and nothing else, so the
 * clients build their forms from the declaration and never from lists of
 * their own.
 */

export interface LetterInput {
  /** The `{KEY}` a strategy's prompt reads, or the `[KEY]` a template's text holds. */
  key: string;
  label: string;
  maxLength: number;
  required: boolean;
}

export type LetterInputs =
  | { ok: true; values: Record<string, string> }
  | { ok: false; error: string };

/**
 * The letter's inputs from what the client sent: only declared keys, each text
 * within its limit, trimmed; a blank optional input is left out. The error
 * names the key, for a 400.
 */
export function readLetterInputs(inputs: LetterInput[], given: unknown): LetterInputs {
  if (typeof given !== "object" || given === null || Array.isArray(given)) {
    return { ok: false, error: "variables must be an object of the letter's inputs" };
  }
  const sent = given as Record<string, unknown>;
  const stray = Object.keys(sent).find((key) => !inputs.some((input) => input.key === key));
  if (stray) return { ok: false, error: `${stray} is not an input of this letter` };

  const values: Record<string, string> = {};
  for (const input of inputs) {
    const read = readLetterInput(input, sent[input.key]);
    if ("error" in read) return { ok: false, error: read.error };
    if (read.value) values[input.key] = read.value;
  }
  return { ok: true, values };
}

function readLetterInput(input: LetterInput, raw: unknown): { value: string } | { error: string } {
  if (raw !== undefined && typeof raw !== "string") return { error: `${input.key} must be text` };
  const value = (raw ?? "").trim();
  if (!value && input.required) return { error: `${input.key} is required` };
  if (value.length > input.maxLength) {
    return { error: `${input.key} must be ${input.maxLength} characters or fewer` };
  }
  return { value };
}
