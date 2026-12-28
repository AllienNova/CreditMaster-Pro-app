/**
 * AI assistant (POST /ai/chat). Only a real reply is shown as one: a failed
 * request says so and offers to send the same question again.
 */

import React, { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChatBubble } from "../../src/components/chat/ChatBubble";
import { ChatInput } from "../../src/components/chat/ChatInput";
import { SuggestionChips } from "../../src/components/chat/SuggestionChips";
import {
  EmptyNote,
  ErrorState,
  kit,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { api } from "../../src/services/api/client";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

type Failure = "credits" | "other";

const QUESTIONS = [
  "How do I start a budget?",
  "What affects a credit score?",
  "How do I build an emergency fund?",
];

/** The route adds no instructions of its own, so they are sent with each request. */
const INSTRUCTIONS =
  "You are the AI assistant in Fynvita, a financial education app. Answer questions about budgeting, saving, debt and credit in plain, short sentences. You cannot see the user's accounts, so do not state facts about them. Never promise a credit score change, an approval or a return. For legal, tax or investment decisions, suggest a qualified professional.";

/** A resend can cost credits again, so nothing is retried or queued for later. */
const SEND_ONCE = { offlineSupport: false, retryCount: 0, timeout: 60_000 };

export default function ChatScreen() {
  const router = useRouter();
  const scrollRef = useRef<ScrollView>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isWaiting, setIsWaiting] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const requestReply = async (conversation: ChatMessage[]) => {
    setMessages(conversation);
    setFailure(null);
    setIsWaiting(true);
    const res = await api
      .post<{ content?: string }>(
        "/ai/chat",
        {
          messages: [{ role: "system", content: INSTRUCTIONS }, ...conversation],
        },
        SEND_ONCE,
      )
      .catch(() => null);
    setIsWaiting(false);
    const reply = res?.success ? res.data?.content?.trim() : undefined;
    if (reply) {
      setMessages([...conversation, { role: "assistant", content: reply }]);
    } else {
      setFailure(res?.error?.code === "HTTP_402" ? "credits" : "other");
    }
  };

  const ask = (question: string) => {
    // A question left unanswered by a failure is replaced, not stacked.
    const answered =
      messages[messages.length - 1]?.role === "user"
        ? messages.slice(0, -1)
        : messages;
    void requestReply([...answered, { role: "user", content: question }]);
  };

  return (
    <SafeAreaView style={kit.screen} edges={["top", "bottom"]}>
      <ScreenHeader title="AI assistant" />
      <KeyboardAvoidingView
        style={kit.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={kit.content}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd()}
        >
          <Text style={kit.muted}>
            Answers come from AI and can be wrong. They are general education,
            not financial, legal or tax advice. The assistant cannot see your
            accounts. Each answer uses AI credits.
          </Text>
          {messages.length === 0 ? (
            <SuggestionChips suggestions={QUESTIONS} onChoose={ask} />
          ) : null}
          {messages.map(({ role, content }, index) => (
            <ChatBubble key={index} role={role} content={content} />
          ))}
          {isWaiting ? <LoadingState label="Waiting for an answer" /> : null}
          {failure === "credits" ? (
            <EmptyNote
              title="You do not have enough AI credits for this."
              message="Your question was not answered."
              actionTitle="See your plan"
              onAction={() => router.push("/billing")}
            />
          ) : null}
          {failure === "other" ? (
            <ErrorState
              message="No answer came back. Your question is still here."
              onRetry={() => void requestReply(messages)}
            />
          ) : null}
        </ScrollView>
        <ChatInput onSend={ask} busy={isWaiting} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
