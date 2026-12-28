/**
 * Money chat: /api/chat/financial/sessions and .../sessions/[id]/messages.
 *
 * Messages are sent to the session's own route, not to /chat/financial: that
 * one looks the session up through a cookie, which a phone does not have, and
 * answers "not found" for every real session.
 */

import { api } from "./client";
import type { ApiResponse } from "./types";

export const MAX_CHAT_CHARS = 4000;

/** A reply is written by a language model, which can take a while. */
const REPLY_TIMEOUT_MS = 60_000;

/** A repeated send would ask, and store, the question twice. */
const ONCE_ONLINE = { offlineSupport: false, retryCount: 0 };

export interface FinancialChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
}

interface WebChatSession {
  id: string;
}

interface WebSendResult {
  userMessage?: FinancialChatMessage | null;
  assistantMessage?: FinancialChatMessage | null;
  /** Set instead of the two rows when the server could not read them back. */
  reply?: string;
}

const failed = (res: ApiResponse<unknown>) => ({
  success: false as const,
  error: res.error,
});

export const financialChatApi = {
  /** The latest conversation, or null when the user has never started one. */
  getLatestSessionId: async (): Promise<ApiResponse<string | null>> => {
    const res = await api.get<{ sessions?: WebChatSession[] }>(
      "/chat/financial/sessions?limit=1",
    );
    if (!res.success || !res.data) return failed(res);
    return { success: true, data: res.data.sessions?.[0]?.id ?? null };
  },

  createSession: async (): Promise<ApiResponse<string>> => {
    const res = await api.post<{ session?: WebChatSession }>(
      "/chat/financial/sessions",
      {},
      ONCE_ONLINE,
    );
    return res.success && res.data?.session
      ? { success: true, data: res.data.session.id }
      : failed(res);
  },

  getMessages: async (
    sessionId: string,
  ): Promise<ApiResponse<FinancialChatMessage[]>> => {
    const res = await api.get<{ messages?: FinancialChatMessage[] }>(
      `/chat/financial/sessions/${sessionId}/messages?limit=100`,
    );
    return res.success && res.data
      ? { success: true, data: res.data.messages ?? [] }
      : failed(res);
  },

  send: async (
    sessionId: string,
    content: string,
  ): Promise<ApiResponse<FinancialChatMessage[]>> => {
    const res = await api.post<WebSendResult>(
      `/chat/financial/sessions/${sessionId}/messages`,
      { content },
      { ...ONCE_ONLINE, timeout: REPLY_TIMEOUT_MS },
    );
    if (!res.success || !res.data) return failed(res);

    const timestamp = new Date().toISOString();
    const { userMessage, assistantMessage, reply } = res.data;
    const answer =
      assistantMessage ??
      (reply
        ? { id: `reply-${timestamp}`, role: "assistant" as const, content: reply, timestamp }
        : null);
    if (!answer) return failed(res);
    return {
      success: true,
      data: [
        userMessage ?? { id: `sent-${timestamp}`, role: "user", content, timestamp },
        answer,
      ],
    };
  },
};
