"use client";

import React, { useState, useRef, useEffect } from "react";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  /**
   * Absent on the greeting. The greeting is rendered on the server, so a clock
   * time there is formatted once with the server's clock and locale and again
   * with the browser's, and React reports a hydration mismatch (error #418).
   */
  timestamp?: Date;
}

export default function AIChatPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      role: "assistant",
      content:
        "Hello. You can ask about:\n\n• Understanding your credit report\n• How disputes work and what a letter should say\n• What affects a credit score\n• Ways to pay down debt\n\nWhat would you like to know?",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Only the greeting is showing: scrolling now would move the whole page.
    if (messages.length <= 1) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: input,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: input }),
      });

      // `/api/ai/chat` answers `{ success, data: { content, model, usage } }`.
      // This read `.response`, which the route has never returned, so `content`
      // fell through to the apology on EVERY successful reply — the assistant
      // had never once shown what it actually said. The credit for the call
      // was still deducted server-side before the answer was thrown away.
      const body = (await response.json()) as {
        data?: { content?: string | null };
      } | null;
      const content = body?.data?.content;

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content:
          content ||
          "I apologize, but I couldn't process your request. Please try again.",
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content:
            "I'm having trouble connecting. Please check your connection and try again.",
          timestamp: new Date(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const quickActions = [
    "What affects my credit score?",
    "Help me dispute a late payment",
    "What is credit utilization?",
    "Generate a goodwill letter",
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex flex-col">
      <div className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 flex flex-col">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
          Credit assistant
        </h1>
        {/* Messages */}
        <div
          role="log"
          aria-label="Conversation"
          tabIndex={0}
          className="flex-1 overflow-y-auto space-y-4 mb-4"
        >
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[80%] rounded-xl px-4 py-3 ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white"
                    : "bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700"
                }`}
              >
                <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                {msg.timestamp && (
                  <p
                    className={`text-xs mt-1 ${msg.role === "user" ? "text-blue-200" : "text-gray-400 dark:text-slate-500"}`}
                  >
                    {msg.timestamp.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start" role="status">
              <span className="sr-only">Waiting for a reply</span>
              <div className="bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 rounded-xl px-4 py-3">
                <div className="flex space-x-2">
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                  <div
                    className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                    style={{ animationDelay: "0.1s" }}
                  ></div>
                  <div
                    className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                    style={{ animationDelay: "0.2s" }}
                  ></div>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick Actions */}
        {messages.length <= 1 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {quickActions.map((action, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setInput(action)}
                className="px-3 py-2 bg-white border border-gray-200 dark:border-slate-700 rounded-full text-sm text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition-colors"
              >
                {action}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div className="flex items-center space-x-3 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-2">
          <input
            type="text"
            aria-label="Your message"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder="Ask me anything about credit repair..."
            className="flex-1 px-4 py-2 focus:outline-none"
            disabled={loading}
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
