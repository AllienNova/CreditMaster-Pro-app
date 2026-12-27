/**
 * @jest-environment node
 *
 * /api/tax/documents/upload: negative auth (TASK-AUTH-03f), and who the stored
 * row belongs to. The server writes it with its own client and the signed-in
 * user's id; clients hold no write grant on tax_documents (20261022000310).
 */

import { NextRequest } from "next/server";

const USER = "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const OTHER = "9f8e7d6c-5b4a-4392-8d7c-6b5a49382716";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockProcessDocument = jest.fn();
const mockFrom = jest.fn();
const mockInsert = jest.fn();
const mockSingle = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) =>
      mockValidateFromHeaders(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));
jest.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: { from: (table: string) => mockFrom(table) },
}));
jest.mock("@/lib/tax/documents", () => ({
  taxDocumentProcessor: {
    processDocument: (...args: unknown[]) => mockProcessDocument(...args),
  },
}));

import { POST } from "../route";

function createMockRequest(form: Map<string, unknown> = new Map()): NextRequest {
  const url = "http://localhost:3000/api/tax/documents/upload";
  return {
    url,
    method: "POST",
    formData: jest.fn().mockResolvedValue(form),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

const w2 = () =>
  new File([new Uint8Array([37, 80, 68, 70])], "w2-2025.pdf", {
    type: "application/pdf",
  });

describe("negative-auth – /api/tax/documents/upload", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
  });

  it("POST returns 401 when the request is not authenticated", async () => {
    const res = await POST(createMockRequest());
    expect(res.status).toBe(401);
  });
});

describe("/api/tax/documents/upload stores the document as the signed-in user", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: USER, email: "user@example.test" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
    mockProcessDocument.mockResolvedValue({
      documentId: "doc-1",
      documentType: "W2",
      documentTypeConfidence: 0.97,
      taxYear: 2025,
      extractedData: { wages: 1 },
      overallConfidence: 0.95,
      providersUsed: ["test-ocr"],
      requiresReview: false,
      reviewReasons: [],
      validationErrors: [],
      isValid: true,
      processedAt: new Date("2026-10-23T00:00:00.000Z"),
      totalProcessingTimeMs: 12,
    });
    mockFrom.mockReturnValue({ insert: mockInsert });
    mockInsert.mockReturnValue({ select: () => ({ single: mockSingle }) });
    mockSingle.mockResolvedValue({ data: { id: "row-1" }, error: null });
  });

  it("writes the row through the server's client with the signed-in user's id, whatever the form says", async () => {
    const res = await POST(
      createMockRequest(
        new Map<string, unknown>([
          ["file", w2()],
          ["taxYear", "2025"],
          ["user_id", OTHER],
        ]),
      ),
    );

    expect(res.status).toBe(200);
    expect(mockFrom).toHaveBeenCalledWith("tax_documents");
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: USER,
        tax_year: 2025,
        document_type: "W2",
        document_name: "w2-2025.pdf",
        is_verified: true,
      }),
    );
    expect(mockProcessDocument).toHaveBeenCalledWith(USER, expect.anything());
    await expect(res.json()).resolves.toMatchObject({
      success: true,
      data: { documentId: "doc-1" },
    });
  });

  it("answers 500, and does not claim the document was saved, when the row cannot be written", async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { message: "permission denied for table tax_documents" },
    });
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(
      createMockRequest(new Map<string, unknown>([["file", w2()]])),
    );

    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toMatchObject({
      success: false,
      error: "Storage error",
    });
    consoleError.mockRestore();
  });
});
