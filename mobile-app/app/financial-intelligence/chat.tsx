/**
 * Money chat: the user's saved conversation with the assistant. A message that
 * could not be sent goes back into the box, so nothing typed is lost.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { EmptyNotice } from "../../src/components/financial/EmptyNotice";
import { lightTheme as theme } from "../../src/constants/theme";
import {
  financialChatApi,
  MAX_CHAT_CHARS,
  type FinancialChatMessage,
} from "../../src/services/api/financialChat";

const TITLE = "Money chat";
const NOT_SENT = "Your message was not sent. Try again.";

const byTime = (a: FinancialChatMessage, b: FinancialChatMessage) =>
  a.timestamp.localeCompare(b.timestamp);

function Message({ message }: { message: FinancialChatMessage }) {
  const mine = message.role === "user";
  return (
    <View
      style={[styles.bubble, mine ? styles.mine : styles.theirs]}
      accessible
      accessibilityLabel={`${mine ? "You" : "Assistant"}: ${message.content}`}
    >
      <Text style={mine ? styles.mineText : styles.theirsText}>
        {message.content}
      </Text>
    </View>
  );
}

export default function FinancialChatScreen() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<FinancialChatMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const listRef = useRef<FlatList<FinancialChatMessage>>(null);

  const load = useCallback(async () => {
    setFailed(false);
    setMessages(null);
    const latest = await financialChatApi.getLatestSessionId();
    if (!latest.success) return setFailed(true);
    const id = latest.data ?? null;
    setSessionId(id);
    if (!id) return setMessages([]);
    const history = await financialChatApi.getMessages(id);
    if (!history.success || !history.data) return setFailed(true);
    setMessages(history.data.filter((m) => m.role !== "system").sort(byTime));
  }, []);

  useEffect(() => {
    load().catch(() => setFailed(true));
  }, [load]);

  /** A conversation is only created once there is something to put in it. */
  const deliver = async (content: string) => {
    let id = sessionId;
    if (!id) {
      const created = await financialChatApi.createSession();
      if (!created.success || !created.data) return null;
      id = created.data;
      setSessionId(id);
    }
    const res = await financialChatApi.send(id, content);
    return res.success && res.data ? res.data : null;
  };

  const send = async () => {
    const content = draft.trim();
    if (!content || sending) return;
    setDraft("");
    setSendError(null);
    setSending(content);
    const added = await deliver(content).catch(() => null);
    setSending(null);
    if (added) {
      setMessages((current) => [...(current ?? []), ...added]);
    } else {
      setDraft(content);
      setSendError(NOT_SENT);
    }
  };

  const startNew = () => {
    setSessionId(null);
    setMessages([]);
    setSendError(null);
  };

  if (failed) {
    return (
      <ScreenError
        title={TITLE}
        message="We could not load your conversation."
        onRetry={load}
      />
    );
  }
  if (!messages) {
    return (
      <ScreenLoading title={TITLE} message="Loading your conversation..." />
    );
  }

  const canSend = draft.trim().length > 0 && !sending;
  const scrollToEnd = () => listRef.current?.scrollToEnd({ animated: true });

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <ScreenHeader
        title={TITLE}
        right={
          messages.length > 0 ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: !!sending }}
              disabled={!!sending}
              onPress={startNew}
              style={styles.newChat}
            >
              <Text style={styles.newChatText}>New chat</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(message) => message.id}
          renderItem={({ item }) => <Message message={item} />}
          contentContainerStyle={styles.list}
          onContentSizeChange={scrollToEnd}
          ListEmptyComponent={
            sending ? null : (
              <EmptyNotice
                title="Ask about your money"
                message="Budgets, spending, debt or saving. Your conversation is saved to your account."
              />
            )
          }
          ListFooterComponent={
            sending ? (
              <>
                <View style={[styles.bubble, styles.mine]}>
                  <Text style={styles.mineText}>{sending}</Text>
                </View>
                <Text style={styles.note} accessibilityLiveRegion="polite">
                  Writing a reply...
                </Text>
              </>
            ) : null
          }
        />
        {sendError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {sendError}
          </Text>
        ) : null}
        <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel="Your message"
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            maxLength={MAX_CHAT_CHARS}
            multiline
            placeholder="Type a question"
            placeholderTextColor={theme.colors.textSecondary}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !canSend, busy: !!sending }}
            disabled={!canSend}
            onPress={send}
            style={[styles.send, !canSend && styles.sendDisabled]}
          >
            <Ionicons name="send" size={20} color={theme.colors.background} />
          </TouchableOpacity>
        </View>
        <Text style={styles.note}>
          Replies are written by AI and can be wrong. This is general
          information, not financial advice.
        </Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  list: { padding: theme.spacing.md, flexGrow: 1 },
  bubble: {
    maxWidth: "85%",
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.lg,
    marginBottom: theme.spacing.sm,
  },
  mine: { alignSelf: "flex-end", backgroundColor: theme.colors.primaryDark },
  theirs: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.backgroundSecondary,
  },
  mineText: { fontSize: 15, lineHeight: 22, color: "#FFFFFF" },
  theirsText: { fontSize: 15, lineHeight: 22, color: theme.colors.text },
  newChat: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: theme.spacing.sm,
  },
  newChatText: {
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primaryDark,
  },
  error: {
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
    color: theme.colors.error,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 10,
    fontSize: 15,
    color: theme.colors.text,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.primaryDark,
  },
  sendDisabled: { opacity: 0.4 },
  note: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.textSecondary,
    padding: theme.spacing.md,
  },
});
