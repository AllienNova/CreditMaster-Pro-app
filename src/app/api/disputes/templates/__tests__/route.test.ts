/**
 * GET /api/disputes/templates (ADR-0020): the one template catalogue, the one
 * template mode fills, with what each template asks for.
 *
 * Until 2026-10-24 this route served a second catalogue (letter-templates.ts)
 * whose ids no letter route knew, so every template picked from it 404'd when
 * written. Its POST, which filled that copy's `{{variables}}`, had no caller
 * and is gone.
 */

import { NextRequest } from "next/server";
import { ALL_DISPUTE_TEMPLATES } from "@/lib/prompts/dispute-templates";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) => mockValidateFromHeaders(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));

import { GET } from "../route";

function listRequest(query = ""): NextRequest {
  const url = `http://localhost:3000/api/disputes/templates${query}`;
  return { url, method: "GET", headers: new Headers(), nextUrl: new URL(url) } as unknown as NextRequest;
}

beforeEach(() => {
  mockValidateFromHeaders.mockResolvedValue({ valid: true, user: { id: "user-1", email: "user@example.com" } });
  mockResolveRoleFromDb.mockResolvedValue("user");
});

it("returns 401 when not authenticated", async () => {
  mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });

  expect((await GET(listRequest())).status).toBe(401);
});

it("lists every template template mode can write, with what each asks for and not its text", async () => {
  const json = await (await GET(listRequest())).json();

  expect(json.success).toBe(true);
  expect(json.data.templates.map((t: { id: string }) => t.id)).toEqual(ALL_DISPUTE_TEMPLATES.map((t) => t.id));
  const inquiry = json.data.templates.find((t: { id: string }) => t.id === "unauthorized_hard_inquiry");
  expect(inquiry.category).toEqual({ id: "inquiries", name: "Hard Inquiry Disputes" });
  expect(inquiry.letter).toEqual({
    inputs: [
      expect.objectContaining({ key: "CREDITOR_NAME", required: true }),
      expect.objectContaining({ key: "INQUIRY_DATE", required: true }),
      expect.objectContaining({ key: "SSN_LAST_4", required: false, maxLength: 4 }),
    ],
    referencesAccount: false,
    itemInput: "CREDITOR_NAME",
  });
  expect(JSON.stringify(json)).not.toContain("[YOUR_NAME]");
});

it("says which templates name the account by its last four digits", async () => {
  const json = await (await GET(listRequest())).json();
  const naming = json.data.templates
    .filter((t: { letter: { referencesAccount: boolean } }) => t.letter.referencesAccount)
    .map((t: { id: string }) => t.id);

  expect(naming).toEqual(
    ALL_DISPUTE_TEMPLATES.filter((t) => t.template.includes("[ACCOUNT_LAST4]")).map((t) => t.id),
  );
  expect(naming).toContain("obsolete_debt");
  expect(naming).not.toContain("bankruptcy_discharge");
});

it("lists one category's templates, and every category", async () => {
  const json = await (await GET(listRequest("?category=time_barred"))).json();

  expect(json.data.templates.map((t: { id: string }) => t.id)).toEqual(["obsolete_debt", "bankruptcy_discharge"]);
  expect(json.data.categories.map((c: { id: string }) => c.id)).toEqual([
    "inquiries",
    "time_barred",
    "identity",
    "account_status",
    "payment_history",
    "special_protections",
  ]);
});

// Pinned, not read from the catalogue: a template dropped from it or filed
// elsewhere changes what every client lists under each category.
it("files each template under its category", async () => {
  const json = await (await GET(listRequest())).json();

  expect(
    Object.fromEntries(
      json.data.templates.map((t: { id: string; category: { id: string } }) => [t.id, t.category.id]),
    ),
  ).toEqual({
    unauthorized_hard_inquiry: "inquiries",
    obsolete_debt: "time_barred",
    bankruptcy_discharge: "time_barred",
    mixed_credit_file: "identity",
    incorrect_account_status: "account_status",
    paid_collection_reporting: "account_status",
    chargeoff_after_settlement: "account_status",
    inaccurate_payment_history: "payment_history",
    medical_debt_under_500: "special_protections",
    student_loan_rehabilitation: "special_protections",
  });
});

it("refuses an empty category, rather than listing every template", async () => {
  const res = await GET(listRequest("?category="));

  expect(res.status).toBe(400);
  expect((await res.json()).error).toMatch(/^category must be one of inquiries, /);
});

it("refuses a category that is not one, rather than listing nothing", async () => {
  const res = await GET(listRequest("?category=late_payments"));

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({
    success: false,
    error:
      "category must be one of inquiries, time_barred, identity, account_status, payment_history, special_protections",
  });
});
