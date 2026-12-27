/**
 * Document scanner: pulls amounts and dates out of a photo or PDF.
 */

import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { GeminiGate } from "../../src/components/GeminiGate";
import { useTheme } from "../../src/hooks/useTheme";
import {
  geminiApi,
  type DocumentAnalysisData,
} from "../../src/services/api/gemini";

type SupportedMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "application/pdf";

function mapActionRoute(href: string): string {
  if (href.includes("dispute")) return "/dispute/create";
  if (href.includes("tax")) return "/tax";
  if (href.includes("coach")) return "/coach";
  return "/documents";
}

export default function DocumentScanScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [loading, setLoading] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<DocumentAnalysisData | null>(null);

  const runAnalysis = async (
    uri: string,
    mimeType: SupportedMime,
    name: string,
  ) => {
    setLoading(true);
    setErrorMsg(null);
    setFileName(name);
    try {
      const base64Data = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const res = await geminiApi.analyzeDocument({
        mimeType,
        base64Data,
        fileName: name,
      });
      if (res.success && res.data) {
        setAnalysis(res.data);
      } else {
        setErrorMsg(
          res.error?.message || "Document analysis failed. Try again.",
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not analyze document.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
    });
    const asset = res.assets?.[0];
    if (res.canceled || !asset) return;
    const rawMime = asset.mimeType || "image/jpeg";
    const mime: SupportedMime =
      rawMime === "image/png" || rawMime === "image/webp"
        ? rawMime
        : "image/jpeg";
    await runAnalysis(asset.uri, mime, asset.fileName || "document-image.jpg");
  };

  const handlePickPdf = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      copyToCacheDirectory: true,
    });
    const asset = res.assets?.[0];
    if (res.canceled || !asset) return;
    const rawMime = asset.mimeType || "application/pdf";
    const mime: SupportedMime =
      rawMime === "image/png" ||
      rawMime === "image/jpeg" ||
      rawMime === "image/webp"
        ? rawMime
        : "application/pdf";
    await runAnalysis(asset.uri, mime, asset.name);
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      <View style={styles.header}>
        <TouchableOpacity
          testID="scan-back-btn"
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: colors.card }]}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text }]}>
            Scan a document
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Pull out the amounts and dates
          </Text>
        </View>
      </View>

      <GeminiGate need="documents">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Choose a Document
          </Text>
          <View style={styles.buttonRow}>
            <TouchableOpacity
              testID="pick-photo-btn"
              style={[styles.pickBtn, { backgroundColor: colors.primary }]}
              onPress={handlePickImage}
              disabled={loading}
            >
              <Ionicons name="image-outline" size={20} color="#FFFFFF" />
              <Text style={styles.pickBtnText}>Scan Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="pick-pdf-btn"
              style={[styles.pickBtn, { backgroundColor: colors.secondary }]}
              onPress={handlePickPdf}
              disabled={loading}
            >
              <Ionicons name="document-text-outline" size={20} color="#FFFFFF" />
              <Text style={styles.pickBtnText}>Pick PDF / File</Text>
            </TouchableOpacity>
          </View>
          {fileName ? (
            <Text style={[styles.fileName, { color: colors.textSecondary }]}>
              Selected: {fileName}
            </Text>
          ) : null}
          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Reading your document...
              </Text>
            </View>
          ) : null}
          {errorMsg ? (
            <Text style={[styles.errorText, { color: colors.error }]}>
              {errorMsg}
            </Text>
          ) : null}
        </View>

        {analysis ? (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Summary
            </Text>
            <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
              {analysis.extraction.summary}
            </Text>
            <View style={styles.metaGrid}>
              <Text style={[styles.metaItem, { color: colors.text }]}>
                Issuer: {analysis.extraction.issuerOrMerchant || "—"}
              </Text>
              <Text style={[styles.metaItem, { color: colors.text }]}>
                Total: {analysis.extraction.totalAmount || "—"}
              </Text>
              <Text style={[styles.metaItem, { color: colors.text }]}>
                Due: {analysis.extraction.dueDate || "—"}
              </Text>
            </View>

            {analysis.triage ? (
              <View style={styles.triageWrap}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Calibrated Triage (
                  {analysis.triage.documentCategory.replace(/_/g, " ")})
                </Text>
                <Text style={[styles.metaItem, { color: colors.textSecondary }]}>
                  FCRA Dispute Signal:{" "}
                  {Math.round(
                    analysis.triage.fcraDisputeViable.probability * 100,
                  )}
                  % (conf{" "}
                  {Math.round(
                    analysis.triage.fcraDisputeViable.confidence * 100,
                  )}
                  %)
                </Text>
                <Text style={[styles.metaItem, { color: colors.textSecondary }]}>
                  Tax-Deductible Signal:{" "}
                  {Math.round(
                    analysis.triage.taxDeductibleCandidate.probability * 100,
                  )}
                  %
                </Text>
              </View>
            ) : null}

            {analysis.routedActions.map((action) => (
              <TouchableOpacity
                key={action.id}
                onPress={() => router.push(mapActionRoute(action.href) as never)}
                style={[
                  styles.actionCard,
                  {
                    backgroundColor: colors.backgroundSecondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.actionTextWrap}>
                  <Text style={[styles.actionTitle, { color: colors.text }]}>
                    {action.label}
                  </Text>
                  <Text
                    style={[styles.actionReason, { color: colors.textSecondary }]}
                  >
                    {action.reason}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.primary}
                />
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </ScrollView>
      </GeminiGate>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: { flex: 1 },
  title: { fontSize: 20, fontWeight: "700" },
  subtitle: { fontSize: 13 },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  card: { borderRadius: 14, padding: 16, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: "700" },
  buttonRow: { flexDirection: "row", gap: 10 },
  pickBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  pickBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  fileName: { fontSize: 13 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  loadingText: { fontSize: 13 },
  errorText: { fontSize: 13, fontWeight: "500" },
  bodyText: { fontSize: 14, lineHeight: 20 },
  metaGrid: { gap: 4, marginTop: 4 },
  metaItem: { fontSize: 13 },
  triageWrap: { gap: 4, marginTop: 6 },
  actionCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 4,
  },
  actionTextWrap: { flex: 1, gap: 2 },
  actionTitle: { fontSize: 14, fontWeight: "600" },
  actionReason: { fontSize: 12 },
});
