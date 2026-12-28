/** One chat message. Long-press the text to copy or share it. */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { lightTheme as theme } from "../../constants/theme";

interface ChatBubbleProps {
  role: "user" | "assistant";
  content: string;
}

export function ChatBubble({ role, content }: ChatBubbleProps) {
  const isUser = role === "user";
  return (
    <View
      style={[styles.bubble, isUser ? styles.user : styles.assistant]}
      accessibilityLiveRegion={isUser ? "none" : "polite"}
    >
      <Text style={[styles.author, isUser && styles.userText]}>
        {isUser ? "You" : "AI assistant"}
      </Text>
      <Text selectable style={[styles.content, isUser && styles.userText]}>
        {content}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    maxWidth: "85%",
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.lg,
    gap: theme.spacing.xs,
  },
  user: { alignSelf: "flex-end", backgroundColor: theme.colors.gray900 },
  assistant: { alignSelf: "flex-start", backgroundColor: theme.colors.gray100 },
  author: { fontSize: 13, color: theme.colors.gray700 },
  content: { fontSize: 16, lineHeight: 22, color: theme.colors.text },
  userText: { color: theme.colors.white },
});
