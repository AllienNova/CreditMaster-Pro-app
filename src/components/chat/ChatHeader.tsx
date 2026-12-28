/**
 * The title of the open chat. Account actions live in the app shell.
 */

"use client";

import React from "react";
import { ChatSession } from "@/lib/ai/types/financial-chat.types";

interface ChatHeaderProps {
  currentSessionId: string | null;
  sessions: ChatSession[];
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  currentSessionId,
  sessions,
}) => {
  const currentSession = sessions.find((s) => s.id === currentSessionId);

  return (
    <div
      className="bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 px-6 py-4"
      data-testid="mobile-chat-header"
    >
      <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
        {currentSession
          ? currentSession.title || "Untitled chat"
          : "Financial chat"}
      </h1>
      <p className="text-sm text-gray-500 dark:text-slate-400">
        {currentSession
          ? "Answers are written by AI and can be wrong. Check them before you act."
          : "Choose a chat or start a new one."}
      </p>
    </div>
  );
};
