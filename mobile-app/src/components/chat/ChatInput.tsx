/** Message box and send button. The text stays put until it can be sent. */

import React, { useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../../constants/theme";
import { kit } from "../ScreenKit";

interface ChatInputProps {
  onSend: (message: string) => void;
  /** True while a reply is on its way. */
  busy?: boolean;
  maxLength?: number;
}

export function ChatInput({
  onSend,
  busy = false,
  maxLength = 2000,
}: ChatInputProps) {
  const [text, setText] = useState("");
  const message = text.trim();
  const disabled = busy || !message;

  const send = () => {
    if (disabled) return;
    onSend(message);
    setText("");
  };

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Ask a money question"
          placeholderTextColor={theme.colors.textSecondary}
          accessibilityLabel="Message"
          multiline
          maxLength={maxLength}
        />
        <TouchableOpacity
          style={[styles.send, disabled && styles.sendDisabled]}
          onPress={send}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled, busy }}
        >
          <Ionicons name="send" size={20} color={theme.colors.white} />
        </TouchableOpacity>
      </View>
      {text.length >= maxLength * 0.8 ? (
        <Text style={kit.muted} accessibilityLiveRegion="polite">
          {`${text.length} of ${maxLength} characters`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  row: { flexDirection: "row", alignItems: "flex-end", gap: theme.spacing.sm },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderDark,
    borderRadius: theme.borderRadius.lg,
    fontSize: 16,
    color: theme.colors.text,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.gray900,
  },
  sendDisabled: { backgroundColor: theme.colors.gray500 },
});
