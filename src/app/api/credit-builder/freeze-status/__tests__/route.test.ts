/**
 * Tests for /api/credit-builder/freeze-status
 *
 * The route did not exist until ADR-0013 was decided; the page had been
 * fetching it for months and reading the 404 as "no data", so it rendered
 * "Unprotected · 0 of 3 bureaus frozen" to every user including those who had
 * frozen all three.
 *
 * The load-bearing assertion in here is the PIN one: ADR-0013 D1 decided this
 * surface never holds the credential that lifts a freeze, and a test is the
 * only thing that keeps a later "helpful" column from reintroducing it.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

const mockSelectEq = jest.fn();
const mockUpsert = jest.fn();
const mockInsert = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => ({
      select: () => ({ eq: mockSelectEq }),
      upsert: (...args: unknown[]) => mockUpsert(table, ...args),
      insert: (...args: unknown[]) => mockInsert(table, ...args),
    }),
  }),
}));

import { GET, PUT } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = { id: "user-123", email: "test@example.com", role: "premium" };

function getRequest() {
  const url = "http://localhost:3000/api/credit-builder/freeze-status";
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

function putRequest(body: unknown) {
  const url = "http://localhost:3000/api/credit-builder/freeze-status";
  return {
    url,
    method: "PUT",
    headers: new Headers({ "Content-Type": "application/json" }),
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}

describe("/api/credit-builder/freeze-status", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    mockSelectEq.mockResolvedValue({ data: [], error: null });
    mockUpsert.mockResolvedValue({ error: null });
    mockInsert.mockResolvedValue({ error: null });
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated GET", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      expect((await GET(getRequest())).status).toBe(401);
    });

    it("should return 401 for unauthenticated PUT", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      expect(
        (await PUT(putRequest({ bureau: "experian", status: "frozen" }))).status,
      ).toBe(401);
    });
  });

  describe("GET", () => {
    it("scopes the read to the caller", async () => {
      await GET(getRequest());

      expect(mockSelectEq).toHaveBeenCalledWith("user_id", mockUser.id);
    });

    it("returns all three bureaus as unknown when nothing is recorded", async () => {
      const body = await (await GET(getRequest())).json();

      expect(body.bureaus.map((b: { id: string }) => b.id)).toEqual([
        "experian",
        "equifax",
        "transunion",
      ]);
      expect(
        body.bureaus.every(
          (b: { freezeStatus: string }) => b.freezeStatus === "unknown",
        ),
      ).toBe(true);
    });

    it("reports recorded state and leaves unrecorded bureaus unknown", async () => {
      mockSelectEq.mockResolvedValue({
        data: [
          {
            bureau: "equifax",
            status: "frozen",
            confirmation_number: "CONF-9",
            reported_at: "2026-09-01T00:00:00.000Z",
          },
        ],
        error: null,
      });

      const body = await (await GET(getRequest())).json();
      const byId = Object.fromEntries(
        body.bureaus.map((b: { id: string }) => [b.id, b]),
      );

      expect(byId.equifax.freezeStatus).toBe("frozen");
      expect(byId.equifax.confirmationNumber).toBe("CONF-9");
      expect(byId.experian.freezeStatus).toBe("unknown");
    });

    it("never returns a PIN under any key", async () => {
      // ADR-0013 D1. There is no column to leak, and this fails if one is
      // ever added and joined in here.
      mockSelectEq.mockResolvedValue({
        data: [
          {
            bureau: "experian",
            status: "frozen",
            confirmation_number: "CONF-1",
            reported_at: "2026-09-01T00:00:00.000Z",
          },
        ],
        error: null,
      });

      const serialised = JSON.stringify(
        await (await GET(getRequest())).json(),
      ).toLowerCase();

      expect(serialised).not.toContain("pin");
      expect(serialised).not.toContain("password");
    });

    it("marks the answer as self-reported", async () => {
      const body = await (await GET(getRequest())).json();

      expect(body.selfReported).toBe(true);
    });

    it("fails loudly rather than reporting no freeze on a read error", async () => {
      mockSelectEq.mockResolvedValue({
        data: null,
        error: { message: "connection reset" },
      });

      expect((await GET(getRequest())).status).toBe(500);
    });
  });

  describe("PUT", () => {
    it("rejects an unknown bureau", async () => {
      const response = await PUT(
        putRequest({ bureau: "schufa", status: "frozen" }),
      );

      expect(response.status).toBe(400);
      expect(mockUpsert).not.toHaveBeenCalled();
    });

    it("rejects an unknown status", async () => {
      expect(
        (await PUT(putRequest({ bureau: "experian", status: "melted" }))).status,
      ).toBe(400);
    });

    it("upserts the caller's own row and logs an event", async () => {
      const response = await PUT(
        putRequest({
          bureau: "experian",
          status: "frozen",
          confirmationNumber: " CONF-7 ",
        }),
      );

      expect(response.status).toBe(200);
      expect(mockUpsert).toHaveBeenCalledWith(
        "credit_freeze_status",
        expect.objectContaining({
          user_id: mockUser.id,
          bureau: "experian",
          status: "frozen",
          confirmation_number: "CONF-7",
        }),
        { onConflict: "user_id,bureau" },
      );
      expect(mockInsert).toHaveBeenCalledWith(
        "credit_freeze_events",
        expect.objectContaining({
          user_id: mockUser.id,
          bureau: "experian",
          action: "freeze",
        }),
      );
    });

    it("never writes a pin, even when one is sent", async () => {
      await PUT(
        putRequest({ bureau: "experian", status: "frozen", pin: "1234" }),
      );

      const written = JSON.stringify(mockUpsert.mock.calls[0]);
      expect(written).not.toContain("1234");
      expect(written.toLowerCase()).not.toContain("pin");
    });

    it("logs an unfreeze as an unfreeze", async () => {
      await PUT(putRequest({ bureau: "transunion", status: "unfrozen" }));

      expect(mockInsert).toHaveBeenCalledWith(
        "credit_freeze_events",
        expect.objectContaining({ action: "unfreeze" }),
      );
    });

    it("records no event for an unknown status", async () => {
      // The log is what a user shows a lender; "I stopped being sure" is not
      // an action that happened.
      await PUT(putRequest({ bureau: "equifax", status: "unknown" }));

      expect(mockUpsert).toHaveBeenCalled();
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it("stores no confirmation number when only whitespace is sent", async () => {
      await PUT(
        putRequest({
          bureau: "equifax",
          status: "frozen",
          confirmationNumber: "   ",
        }),
      );

      expect(mockUpsert).toHaveBeenCalledWith(
        "credit_freeze_status",
        expect.objectContaining({ confirmation_number: null }),
        expect.anything(),
      );
    });

    it("reports a failed write rather than claiming success", async () => {
      mockUpsert.mockResolvedValue({ error: { message: "disk full" } });

      expect(
        (await PUT(putRequest({ bureau: "experian", status: "frozen" }))).status,
      ).toBe(500);
    });

    it("reports a failed event write too", async () => {
      mockInsert.mockResolvedValue({ error: { message: "disk full" } });

      expect(
        (await PUT(putRequest({ bureau: "experian", status: "frozen" }))).status,
      ).toBe(500);
    });
  });
});
