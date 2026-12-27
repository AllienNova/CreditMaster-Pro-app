/**
 * Shows a Gemini tool only when the server would accept its calls, so nobody
 * picks a file or types a question that can only be refused.
 */

import React, { type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useGeminiAvailability } from "../hooks/useGeminiAvailability";
import { useTheme } from "../hooks/useTheme";

interface GeminiGateProps {
  /** Set when the tool reads uploaded documents, which have their own switch. */
  need?: "documents";
  children: ReactNode;
}

export function GeminiGate({ need, children }: GeminiGateProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const available = useGeminiAvailability();

  if (!available) {
    return (
      <ActivityIndicator
        style={styles.loading}
        color={colors.primary}
        accessibilityLabel="Checking what is available"
      />
    );
  }

  const isOn = available.tools && (!need || available[need]);
  if (isOn && available.consent) return <>{children}</>;

  return (
    <View style={styles.notice}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {isOn ? "Turn on AI processing to use this tool" : "This tool isn't available yet"}
      </Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        {isOn
          ? "It sends what you type or upload to Google to be processed. You can switch this off again at any time."
          : "We'll add it here when it is ready to use."}
      </Text>
      {isOn ? (
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.link}
          onPress={() => router.push("/settings/privacy")}
        >
          <Text style={[styles.linkText, { color: colors.primary }]}>Open Privacy settings</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { padding: 32 },
  notice: { padding: 24, gap: 8 },
  title: { fontSize: 18, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 24 },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { fontSize: 16, fontWeight: "600" },
});
