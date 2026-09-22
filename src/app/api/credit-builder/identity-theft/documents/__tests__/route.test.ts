/**
 * Tests for /api/credit-builder/identity-theft/documents
 *
 * ADR-0013 D3: a filter over `public.documents`, not a second store. The
 * `.in("type", …)` assertion is the one that matters — without it this route
 * would hand a user's credit reports and ID scans to the identity-theft
 * screen, which is a different set of documents than the one it asked for.
 */

import { NextRequest } from "next/server";

const mockResolveRoleFromDb = jest.fn();
jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/auth/rbac");

const mockEq = jest.fn();
const mockIn = jest.fn();
const mockOrder = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          mockEq(...args);
          return {
            in: (...inArgs: unknown[]) => {
              mockIn(...inArgs);
              return { order: mockOrder };
            },
          };
        },
      }),
    }),
  }),
}));

import { GET } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { rbac } from "@/lib/auth/rbac";

const mockUser = { id: "user-123", email: "test@example.com", role: "premium" };

function request() {
  const url = "http://localhost:3000/api/credit-builder/identity-theft/documents";
  return {
    url,
    method: "GET",
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("GET /api/credit-builder/identity-theft/documents", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResolveRoleFromDb.mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    mockOrder.mockResolvedValue({ data: [], error: null });
  });

  describe("negative-auth", () => {
    it("should return 401 for unauthenticated request", async () => {
      (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
        valid: false,
        user: null,
      });
      expect((await GET(request())).status).toBe(401);
    });
  });

  it("scopes the read to the caller", async () => {
    await GET(request());

    expect(mockEq).toHaveBeenCalledWith("user_id", mockUser.id);
  });

  it("asks only for the six identity-theft types", async () => {
    await GET(request());

    const [column, types] = mockIn.mock.calls[0];
    expect(column).toBe("type");
    expect([...(types as string[])].sort()).toEqual([
      "affidavit",
      "correspondence",
      "dispute_letter",
      "evidence",
      "ftc_report",
      "police_report",
    ]);
  });

  it("does not ask for the general document vocabulary", async () => {
    await GET(request());

    const types = mockIn.mock.calls[0][1] as string[];
    for (const general of ["credit_report", "id", "proof_of_address", "supporting_doc"]) {
      expect(types).not.toContain(general);
    }
  });

  it("returns an empty list when nothing has been uploaded", async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect((await response.json()).documents).toEqual([]);
  });

  it("maps a document to the shape the page renders", async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: "doc-1",
          name: "police-report.pdf",
          type: "police_report",
          uploaded_at: "2026-09-01T09:00:00.000Z",
          s3_url: "https://example.invalid/doc-1",
        },
      ],
      error: null,
    });

    expect((await (await GET(request())).json()).documents[0]).toEqual({
      id: "doc-1",
      name: "police-report.pdf",
      type: "police_report",
      uploadDate: "2026-09-01T09:00:00.000Z",
      url: "https://example.invalid/doc-1",
    });
  });

  it("leaves the url absent when the row has none", async () => {
    mockOrder.mockResolvedValue({
      data: [
        {
          id: "doc-2",
          name: "affidavit.pdf",
          type: "affidavit",
          uploaded_at: "2026-09-02T09:00:00.000Z",
          s3_url: null,
        },
      ],
      error: null,
    });

    expect((await (await GET(request())).json()).documents[0].url).toBeUndefined();
  });

  it("fails loudly rather than reporting no paperwork on a read error", async () => {
    mockOrder.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });

    expect((await GET(request())).status).toBe(500);
  });
});
