/**
 * @jest-environment node
 *
 * R-AG-00 (G-036): tax documents carry SSNs. While `tax_doc_extraction` is off,
 * or its read fails, the upload route answers 404 and no vision vendor client
 * is ever constructed. OPENAI_API_KEY is set on purpose: the processor module
 * builds an OpenAI client at import time whenever a key exists, so loading it
 * at all would fail this test.
 */
import { NextRequest } from "next/server";

process.env.OPENAI_API_KEY = "test-openai-key";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockFlag = jest.fn();
const mockOpenAIConstructor = jest.fn();
const mockProcessDocument = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: { validateFromHeaders: (...a: unknown[]) => mockValidateFromHeaders(...a) },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...a: unknown[]) => mockResolveRoleFromDb(...a),
}));
jest.mock("@/lib/supabase/server", () => ({ createClient: () => Promise.resolve({}) }));
jest.mock("@/lib/flags", () => ({
  isFlagEnabledFailClosed: (...a: unknown[]) => mockFlag(...a),
}));
jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation((...a: unknown[]) => {
    mockOpenAIConstructor(...a);
    return {};
  }),
}));

import { POST } from "../route";

function uploadRequest(): NextRequest {
  const url = "http://localhost:3000/api/tax/documents/upload";
  const form = new Map<string, unknown>([
    ["file", { size: 10, type: "image/png", arrayBuffer: async () => new ArrayBuffer(10) }],
    ["taxYear", "2025"],
  ]);
  return {
    url,
    method: "POST",
    formData: jest.fn().mockResolvedValue(form),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("R-AG-00 tax_doc_extraction gate – /api/tax/documents/upload", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({ valid: true, user: { id: "user-123", email: "u@example.com" } });
    mockResolveRoleFromDb.mockResolvedValue("user");
  });

  it("answers 404 and constructs no vendor client while the flag is off", async () => {
    mockFlag.mockResolvedValue(false);
    const res = await POST(uploadRequest());
    expect(res.status).toBe(404);
    expect(mockFlag).toHaveBeenCalledWith("tax_doc_extraction");
    expect(mockOpenAIConstructor).not.toHaveBeenCalled();
  });

  it("never reads the uploaded file while the flag is off", async () => {
    mockFlag.mockResolvedValue(false);
    const req = uploadRequest();
    await POST(req);
    expect(req.formData).not.toHaveBeenCalled();
  });

  it("loads the processor only once the flag is on", async () => {
    mockFlag.mockResolvedValue(true);
    jest.doMock("@/lib/tax/documents", () => ({
      taxDocumentProcessor: { processDocument: mockProcessDocument },
    }));
    mockProcessDocument.mockResolvedValue({ success: false, errors: ["unreadable"] });
    const res = await POST(uploadRequest());
    expect(res.status).not.toBe(404);
    expect(mockProcessDocument).toHaveBeenCalledTimes(1);
  });
});
