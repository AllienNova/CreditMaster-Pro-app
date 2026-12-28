/** Money chat client: the session routes, and one send per question. */

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock("../client", () => ({
  api: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
  },
}));

import { financialChatApi } from "../financialChat";

const error = { code: "HTTP_500", message: "boom" };
const refused = { success: false, error };
const answer = {
  id: "m2",
  role: "assistant",
  content: "Hi",
  timestamp: "2026-08-01T00:00:01Z",
};
const question = {
  id: "m1",
  role: "user",
  content: "Hello",
  timestamp: "2026-08-01T00:00:00Z",
};

describe("financialChatApi", () => {
  it("tells no conversation yet from a failed read", async () => {
    mockGet.mockResolvedValueOnce({
      success: true,
      data: { sessions: [{ id: "s1" }] },
    });
    expect((await financialChatApi.getLatestSessionId()).data).toBe("s1");
    mockGet.mockResolvedValueOnce({ success: true, data: {} });
    expect(await financialChatApi.getLatestSessionId()).toEqual({
      success: true,
      data: null,
    });
    mockGet.mockResolvedValueOnce(refused);
    expect(await financialChatApi.getLatestSessionId()).toEqual(refused);
  });

  it("creates a session, and fails when the reply names none", async () => {
    mockPost.mockResolvedValueOnce({
      success: true,
      data: { session: { id: "s2" } },
    });
    expect(await financialChatApi.createSession()).toEqual({
      success: true,
      data: "s2",
    });
    mockPost.mockResolvedValueOnce({ success: true, data: {} });
    expect((await financialChatApi.createSession()).success).toBe(false);
  });

  it("reads messages, and reports a failure as one", async () => {
    mockGet.mockResolvedValueOnce({
      success: true,
      data: { messages: [question] },
    });
    expect((await financialChatApi.getMessages("s1")).data).toEqual([question]);
    mockGet.mockResolvedValueOnce({ success: true, data: {} });
    expect((await financialChatApi.getMessages("s1")).data).toEqual([]);
    mockGet.mockResolvedValueOnce(refused);
    expect(await financialChatApi.getMessages("s1")).toEqual(refused);
  });

  it("sends to the session's own route, without queueing or retrying", async () => {
    mockPost.mockResolvedValueOnce({
      success: true,
      data: { userMessage: question, assistantMessage: answer },
    });
    const res = await financialChatApi.send("s1", "Hello");
    expect(res.data).toEqual([question, answer]);
    expect(mockPost).toHaveBeenCalledWith(
      "/chat/financial/sessions/s1/messages",
      { content: "Hello" },
      expect.objectContaining({ offlineSupport: false, retryCount: 0 }),
    );
  });

  it("keeps a reply the server could not read back", async () => {
    mockPost.mockResolvedValueOnce({ success: true, data: { reply: "Hi" } });
    const res = await financialChatApi.send("s1", "Hello");
    expect(res.data).toMatchObject([
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi" },
    ]);
  });

  it("never makes up an answer", async () => {
    mockPost.mockResolvedValueOnce({
      success: true,
      data: { userMessage: question },
    });
    expect((await financialChatApi.send("s1", "Hello")).success).toBe(false);
    mockPost.mockResolvedValueOnce(refused);
    expect(await financialChatApi.send("s1", "Hello")).toEqual(refused);
  });
});
