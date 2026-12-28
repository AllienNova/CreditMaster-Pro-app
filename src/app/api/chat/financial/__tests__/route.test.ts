/**
 * Negative-auth tests for /api/chat/financial (TASK-AUTH-03f)
 */

import { NextRequest } from "next/server";

const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockSingle = jest.fn();
const mockSendMessage = jest.fn();
const SESSION = "11111111-1111-4111-8111-111111111111";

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
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: () => ({ single: (...args: unknown[]) => mockSingle(...args) }),
      }),
    }),
  },
  // Cookie-scoped: a mobile caller sends a bearer token, so this sees no user.
  createClient: () => {
    throw new Error("read the session with the service-role client");
  },
}));
jest.mock("@/lib/ai/financial-chat-engine", () => ({
  FinancialChatEngine: class {
    sendMessage = (...args: unknown[]) => mockSendMessage(...args);
  },
}));

import { POST } from "../route";

function createMockRequest(body: unknown): NextRequest {
  const url = "http://localhost:3000/api/chat/financial";
  return {
    url,
    method: "POST",
    json: jest.fn().mockResolvedValue(body),
    headers: new Headers(),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

describe("negative-auth – /api/chat/financial", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "attacker-1", email: "attacker@example.com" },
    });
    mockResolveRoleFromDb.mockResolvedValue("user");
  });

  it("POST returns 401 when the request is not authenticated", async () => {
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
    const res = await POST(
      createMockRequest({ sessionId: "s-1", message: "hi" }),
    );
    expect(res.status).toBe(401);
  });

  it("POST returns 403 (IDOR) when posting to another user's session", async () => {
    mockSingle.mockResolvedValue({
      data: { user_id: "victim-1" },
      error: null,
    });
    const res = await POST(
      createMockRequest({ sessionId: SESSION, message: "hi" }),
    );
    expect(res.status).toBe(403);
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("POST sends the message for the owner of the session", async () => {
    mockSingle.mockResolvedValue({ data: { user_id: "attacker-1" }, error: null });
    mockSendMessage.mockResolvedValue({ content: "reply" });
    const res = await POST(createMockRequest({ sessionId: SESSION, message: "hi" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ content: "reply" });
    expect(mockSendMessage).toHaveBeenCalledWith(SESSION, "hi");
  });

  it("POST stops a user who sends more than 20 messages a minute", async () => {
    mockValidateFromHeaders.mockResolvedValue({
      valid: true,
      user: { id: "fast-typer", email: "user@example.com" },
    });
    mockSingle.mockResolvedValue({ data: { user_id: "fast-typer" }, error: null });
    mockSendMessage.mockResolvedValue({ content: "reply" });
    const send = () => POST(createMockRequest({ sessionId: SESSION, message: "hi" }));
    for (let i = 0; i < 20; i++) await send();

    expect((await send()).status).toBe(429);
    expect(mockSendMessage).toHaveBeenCalledTimes(20);
  });

  it("POST returns 404 when the session does not exist", async () => {
    mockSingle.mockResolvedValue({ data: null, error: { message: "none" } });
    const res = await POST(createMockRequest({ sessionId: SESSION, message: "hi" }));
    expect(res.status).toBe(404);
  });

  it("POST returns 400 for a session id that is not a UUID", async () => {
    const res = await POST(createMockRequest({ sessionId: "s-1", message: "hi" }));
    expect(res.status).toBe(400);
    expect(mockSingle).not.toHaveBeenCalled();
  });
});
