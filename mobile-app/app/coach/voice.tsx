/**
 * Financial research: a question answered from the web, with its sources.
 *
 * The route keeps its /coach/voice path, but there is no voice session here:
 * the app has no audio client for one yet.
 */

import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../src/hooks/useTheme";
import {
  geminiApi,
  type GroundedResearchData,
} from "../../src/services/api/gemini";
import { GeminiGate } from "../../src/components/GeminiGate";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

function ResearchTool() {
  const { colors } = useTheme();
  const [query, setQuery] = useState("");
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchResult, setResearchResult] =
    useState<GroundedResearchData | null>(null);

  const handleRunResearch = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setResearchError("Enter a question (at least 3 characters).");
      return;
    }
    setResearchLoading(true);
    setResearchError(null);
    try {
      const res = await geminiApi.runResearch({
        query: trimmed,
        mode: "grounded",
        previousInteractionId: researchResult?.interactionId,
      });
      if (res.success && res.data) {
        setResearchResult(res.data);
        setQuery("");
      } else {
        setResearchError(
          res.error?.message || "The search failed. Please try again.",
        );
      }
    } catch (err) {
      setResearchError(
        err instanceof Error ? err.message : "The search failed. Please try again.",
      );
    } finally {
      setResearchLoading(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      testID="coach-voice-screen"
    >
      {/* Grounded Financial Research */}
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <View style={styles.cardHeader}>
          <Ionicons name="globe-outline" size={24} color={colors.secondary} />
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: colors.text }]}>
              Ask a question
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Answers come from the web, with links so you can check them.
            </Text>
          </View>
        </View>

        <TextInput
          testID="research-query-input"
          accessibilityLabel="Your question"
          value={query}
          onChangeText={setQuery}
          placeholder="Ask about current IRS limits, PSLF, or FCRA rules..."
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            {
              color: colors.text,
              backgroundColor: colors.backgroundSecondary,
              borderColor: colors.border,
            },
          ]}
          multiline
        />

        <TouchableOpacity
          testID="run-research-btn"
          accessibilityRole="button"
          style={[styles.primaryButton, { backgroundColor: colors.secondary }]}
          onPress={handleRunResearch}
          disabled={researchLoading}
        >
          {researchLoading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="search" size={18} color="#FFFFFF" />
          )}
          <Text style={styles.primaryButtonText}>
            {researchLoading ? "Searching..." : "Search"}
          </Text>
        </TouchableOpacity>

        {researchError ? (
          <Text style={[styles.errorText, { color: colors.error }]}>
            {researchError}
          </Text>
        ) : null}

        {researchResult?.answer ? (
          <View
            style={[
              styles.sessionBox,
              {
                backgroundColor: colors.backgroundSecondary,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.answerText, { color: colors.text }]}>
              {researchResult.answer}
            </Text>
            {researchResult.citations.length > 0 ? (
              <View style={styles.citationsWrap}>
                {researchResult.citations.map((c) => (
                  <TouchableOpacity
                    key={c.url}
                    onPress={() => openExternalUrl(c.url)}
                    style={[
                      styles.citationChip,
                      { borderColor: colors.secondary },
                    ]}
                  >
                    <Ionicons
                      name="open-outline"
                      size={14}
                      color={colors.secondary}
                    />
                    <Text
                      style={[styles.citationText, { color: colors.secondary }]}
                      numberOfLines={1}
                    >
                      {c.title}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
        Educational information only — not financial, legal, or tax advice.
      </Text>
    </ScrollView>
  );
}

export default function CoachVoiceScreen() {
  return (
    <GeminiGate>
      <ResearchTool />
    </GeminiGate>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 16 },
  card: {
    borderRadius: 14,
    padding: 16,
    gap: 12,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerText: { flex: 1 },
  title: { fontSize: 17, fontWeight: "700" },
  subtitle: { fontSize: 13, marginTop: 2 },
  primaryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    minHeight: 72,
    textAlignVertical: "top",
  },
  errorText: { fontSize: 13, fontWeight: "500" },
  sessionBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  answerText: { fontSize: 14, lineHeight: 20 },
  citationsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  citationChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: "100%",
  },
  citationText: { fontSize: 12, fontWeight: "600" },
  disclaimer: { fontSize: 12, textAlign: "center", marginTop: 4 },
});
