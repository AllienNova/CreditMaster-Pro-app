import { lastFourDigits, maskAccountNumbers, maskedOrNull, maskedTextList, parseModelJson } from "../model-output";

describe("maskAccountNumbers", () => {
	it.each([
		["Card 4111111111111111.", "Card ••••1111."],
		["Card 4111-1111-1111-1234", "Card ••••1234"],
		["Card 4111 1111 1111 1234", "Card ••••1234"],
		["Amex 3782 822463 10005", "Amex ••••0005"],
		["Account 123456789012", "Account ••••9012"],
	])("masks %p", (text, expected) => {
		expect(maskAccountNumbers(text)).toBe(expected);
	});

	it.each([
		"Paid 2026-11-01, due 2026-12-01",
		"Between 2024 2025 2026",
		"Call 1-800-555-0100",
		"Balance $1,234,567.89",
		"Rate 0.123456789012345",
		"Order 12345678901",
	])("leaves %p alone", (text) => {
		expect(maskAccountNumbers(text)).toBe(text);
	});
});

it("masks values and lists, dropping anything that is not text", () => {
	expect(maskedOrNull(undefined)).toBeNull();
	expect(maskedOrNull("Acct 123456789012")).toBe("Acct ••••9012");
	expect(maskedTextList(["Acct 123456789012", 5, null])).toEqual(["Acct ••••9012"]);
	expect(maskedTextList("not a list")).toEqual([]);
});

it.each([
	["1234-5678", "5678"],
	["12", "12"],
	["none", null],
	[undefined, null],
])("takes the last four digits of %p", (value, expected) => {
	expect(lastFourDigits(value)).toBe(expected);
});

describe("parseModelJson", () => {
	it("returns the object", () => {
		expect(parseModelJson<{ a: number }>('{"a":1}', "report")).toEqual({ a: 1 });
	});

	it.each([undefined, "", "Sorry, I can't."])("throws on %p", (raw) => {
		expect(() => parseModelJson(raw, "report")).toThrow("The model did not return valid JSON for the report");
	});

	it.each(["[]", "null", "3"])("throws on %p, which is not an object", (raw) => {
		expect(() => parseModelJson(raw, "report")).toThrow("The model did not return an object for the report");
	});
});
