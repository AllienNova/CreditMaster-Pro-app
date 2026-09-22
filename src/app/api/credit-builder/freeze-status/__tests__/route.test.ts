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
const mockRpc = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: mockSelectEq }) }),
    rpc: (...args: unknown[]) => mockRpc(...args),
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
    mockRpc.mockResolvedValue({
      data: [{ status_changed: true, reported_at: "2026-09-21T00:00:00.000Z" }],
      error: null,
    });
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
    it("rejects a body that is not JSON with 400, not 500", async () => {
      const url = "http://localhost:3000/api/credit-builder/freeze-status";
      const bad = {
        url,
        method: "PUT",
        headers: new Headers(),
        nextUrl: new URL(url),
        json: async () => {
          throw new SyntaxError("Unexpected token");
        },
      } as unknown as NextRequest;

      const response = await PUT(bad);

      expect(response.status).toBe(400);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    // `null` is valid JSON, so it clears the parse guard above and used to fail
    // on the first property read — a 500 that blamed the server for a bad
    // request. The scalar and array cases reached a 400 only because reading a
    // property off them yields `undefined` rather than throwing.
    it.each([
      ["null", null],
      ["a bare string", "frozen"],
      ["a number", 7],
      ["an array", [{ bureau: "experian", status: "frozen" }]],
    ])("rejects %s body with 400, not 500", async (_label, body) => {
      const response = await PUT(putRequest(body));

      expect(response.status).toBe(400);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("rejects an unknown bureau", async () => {
      const response = await PUT(
        putRequest({ bureau: "schufa", status: "frozen" }),
      );

      expect(response.status).toBe(400);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("rejects an unknown status", async () => {
      expect(
        (await PUT(putRequest({ bureau: "experian", status: "melted" }))).status,
      ).toBe(400);
    });

    it("rejects a confirmation number longer than the column allows", async () => {
      // Uncapped, a single caller could store an arbitrary amount here and
      // bloat every later SELECT of this table.
      const response = await PUT(
        putRequest({
          bureau: "experian",
          status: "frozen",
          confirmationNumber: "A".repeat(65),
        }),
      );

      expect(response.status).toBe(400);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("accepts a confirmation number exactly at the limit", async () => {
      const response = await PUT(
        putRequest({
          bureau: "experian",
          status: "frozen",
          confirmationNumber: "A".repeat(64),
        }),
      );

      expect(response.status).toBe(200);
    });

    it("writes status and event in one call, not two", async () => {
      // Two service-role calls meant the event insert could fail after the
      // status upsert committed, leaving the log behind the state it records.
      const response = await PUT(
        putRequest({
          bureau: "experian",
          status: "frozen",
          confirmationNumber: " CONF-7 ",
        }),
      );

      expect(response.status).toBe(200);
      expect(mockRpc).toHaveBeenCalledTimes(1);
      expect(mockRpc).toHaveBeenCalledWith("record_freeze_status", {
        p_user_id: mockUser.id,
        p_bureau: "experian",
        p_status: "frozen",
        p_confirmation: "CONF-7",
      });
    });

    it("reports when nothing changed, so a re-confirm is not a new action", async () => {
      // The append-only log is what a user shows a lender; a double-click must
      // not read as two freezes.
      mockRpc.mockResolvedValue({
        data: [
          { status_changed: false, reported_at: "2026-09-21T00:00:00.000Z" },
        ],
        error: null,
      });

      const body = await (
        await PUT(putRequest({ bureau: "experian", status: "frozen" }))
      ).json();

      expect(body.success).toBe(true);
      expect(body.statusChanged).toBe(false);
    });

    it("never sends a pin, even when one is in the body", async () => {
      await PUT(
        putRequest({ bureau: "experian", status: "frozen", pin: "1234" }),
      );

      const sent = JSON.stringify(mockRpc.mock.calls[0]);
      expect(sent).not.toContain("1234");
      expect(sent.toLowerCase()).not.toContain("pin");
    });

    it("passes an unknown status through for the RPC to handle", async () => {
      // 'unknown' is the absence of a claim; the RPC records no event for it.
      await PUT(putRequest({ bureau: "equifax", status: "unknown" }));

      expect(mockRpc).toHaveBeenCalledWith(
        "record_freeze_status",
        expect.objectContaining({ p_status: "unknown" }),
      );
    });

    it("stores no confirmation number when only whitespace is sent", async () => {
      await PUT(
        putRequest({
          bureau: "equifax",
          status: "frozen",
          confirmationNumber: "   ",
        }),
      );

      expect(mockRpc).toHaveBeenCalledWith(
        "record_freeze_status",
        expect.objectContaining({ p_confirmation: null }),
      );
    });

    it("reports a failed write rather than claiming success", async () => {
      mockRpc.mockResolvedValue({ data: null, error: { message: "disk full" } });

      expect(
        (await PUT(putRequest({ bureau: "experian", status: "frozen" }))).status,
      ).toBe(500);
    });
  });
});
