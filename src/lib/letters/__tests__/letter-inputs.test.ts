/**
 * Reading what a user tells a strategy or template letter (ADR-0020): only the
 * inputs the letter declares, each text within its limit.
 */
import { readLetterInputs, type LetterInput } from "../letter-inputs";

const INPUTS: LetterInput[] = [
  { key: "COLLECTOR_NAME", label: "The collection agency", maxLength: 120, required: true },
  { key: "AMOUNT", label: "The amount it says you owe", maxLength: 200, required: true },
  { key: "NOTE", label: "Anything else", maxLength: 50, required: false },
];

const GIVEN = { COLLECTOR_NAME: "Midland Credit", AMOUNT: "$1,200" };

it("takes the declared inputs, trimmed", () => {
  expect(readLetterInputs(INPUTS, { ...GIVEN, COLLECTOR_NAME: "  Midland Credit  ", NOTE: " Sent twice " })).toEqual({
    ok: true,
    values: { COLLECTOR_NAME: "Midland Credit", AMOUNT: "$1,200", NOTE: "Sent twice" },
  });
});

it.each([
  ["left out", undefined],
  ["left blank", "   "],
])("leaves an optional input out when it is %s", (_label, note) => {
  const given: Record<string, unknown> = { ...GIVEN };
  if (note !== undefined) given.NOTE = note;

  expect(readLetterInputs(INPUTS, given)).toEqual({ ok: true, values: GIVEN });
});

it.each([
  ["an input the letter does not declare", { ACCOUNT_NUMBER: "7319-0042" }, "ACCOUNT_NUMBER is not an input of this letter"],
  ["a required input left out", { AMOUNT: undefined }, "AMOUNT is required"],
  ["a required input left blank", { AMOUNT: "  " }, "AMOUNT is required"],
  ["an input that is not text", { AMOUNT: 1200 }, "AMOUNT must be text"],
  ["an input over its limit", { AMOUNT: "x".repeat(201) }, "AMOUNT must be 200 characters or fewer"],
  ["an optional input over its limit", { NOTE: "x".repeat(51) }, "NOTE must be 50 characters or fewer"],
])("refuses %s", (_label, change, error) => {
  const given: Record<string, unknown> = { ...GIVEN, ...change };
  // A key the change sets to undefined is one the caller left out.
  for (const [key, value] of Object.entries(change)) if (value === undefined) delete given[key];

  expect(readLetterInputs(INPUTS, given)).toEqual({ ok: false, error });
});

it.each([
  ["no inputs at all", undefined],
  ["inputs that are not an object", ["COLLECTOR_NAME"]],
  ["inputs that are null", null],
])("refuses %s", (_label, given) => {
  expect(readLetterInputs(INPUTS, given)).toEqual({
    ok: false,
    error: "variables must be an object of the letter's inputs",
  });
});
