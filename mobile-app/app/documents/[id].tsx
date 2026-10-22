/**
 * Document detail — the document the user actually tapped.
 *
 * This screen ignored its `id` and always showed a hardcoded "Experian Credit
 * Report" (MOCK_DOC); Delete just went back, View/Share/Download did nothing.
 * Now:
 *   GET    /api/documents/:id           → { document }
 *   GET    /api/documents/:id/download  → { url } (short-lived signed URL)
 *   DELETE /api/documents/:id
 */
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { Card } from "../../src/components/Card";
import { Button } from "../../src/components/Button";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenError } from "../../src/components/ScreenError";
import { api } from "../../src/services/api/client";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

interface ServerDocument {
  id: string;
  name: string;
  originalName?: string;
  type: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  tags?: string[];
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatType(type: string): string {
  return type.replace(/[_-]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export default function DocumentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [doc, setDoc] = useState<ServerDocument | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [busy, setBusy] = useState<"open" | "delete" | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setStatus("loading");
    const res = await api.get<{ document: ServerDocument }>(`/documents/${id}`);
    if (res.success && res.data?.document) {
      setDoc(res.data.document);
      setStatus("ready");
    } else if (res.error?.code === "HTTP_404") {
      setStatus("missing");
    } else {
      setStatus("error");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDocument = async () => {
    setBusy("open");
    const res = await api.get<{ url: string }>(`/documents/${id}/download`);
    setBusy(null);
    if (!res.success || !res.data?.url) {
      Alert.alert("Can't open document", "We couldn't get a secure link. Please try again.");
      return;
    }
    await openExternalUrl(res.data.url);
  };

  const confirmDelete = () => {
    Alert.alert("Delete document?", "This permanently removes the file.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setBusy("delete");
          const res = await api.delete<{ success: boolean }>(`/documents/${id}`, {
            offlineSupport: false,
          });
          setBusy(null);
          if (!res.success) {
            Alert.alert("Not deleted", "We couldn't delete this document. Please try again.");
            return;
          }
          router.back();
        },
      },
    ]);
  };

  if (status === "error") {
    return (
      <ScreenError
        title="Document"
        message="We couldn't load this document."
        onRetry={() => void load()}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Document" />

      {status === "loading" && (
        <View style={styles.center} accessibilityRole="progressbar" accessibilityLabel="Loading document">
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      )}

      {status === "missing" && (
        <View style={styles.center}>
          <Ionicons name="document-outline" size={48} color={theme.colors.textSecondary} />
          <Text style={styles.missingTitle}>Document not found</Text>
          <Text style={styles.missingBody}>It may have been deleted.</Text>
          <Button title="Back to documents" variant="outline" onPress={() => router.back()} />
        </View>
      )}

      {status === "ready" && doc && (
        <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
          <Card style={styles.previewCard}>
            <Ionicons name="document-text" size={48} color={theme.colors.primary} />
            <Text style={styles.docName} accessibilityRole="header">
              {doc.name || doc.originalName}
            </Text>
          </Card>

          <Card style={styles.detailsCard}>
            {[
              ["Type", formatType(doc.type)],
              ["Size", formatSize(doc.size)],
              ["Format", doc.mimeType?.split("/").pop()?.toUpperCase() ?? "—"],
              ["Uploaded", new Date(doc.uploadedAt).toLocaleDateString()],
            ].map(([label, value]) => (
              <View key={label} style={styles.detailRow} accessible>
                <Text style={styles.detailLabel}>{label}</Text>
                <Text style={styles.detailValue}>{value}</Text>
              </View>
            ))}
          </Card>

          {doc.tags && doc.tags.length > 0 && (
            <Card style={styles.detailsCard}>
              <Text style={styles.sectionTitle}>Tags</Text>
              <View style={styles.tagsRow}>
                {doc.tags.map((tag) => (
                  <View key={tag} style={styles.tag}>
                    <Text style={styles.tagText}>{tag}</Text>
                  </View>
                ))}
              </View>
            </Card>
          )}

          <Button
            title={busy === "open" ? "Opening…" : "Open document"}
            onPress={() => void openDocument()}
            loading={busy === "open"}
            style={styles.action}
          />
          <Button
            title={busy === "delete" ? "Deleting…" : "Delete document"}
            variant="ghost"
            onPress={confirmDelete}
            disabled={busy !== null}
            textStyle={{ color: theme.colors.error }}
            style={styles.action}
          />
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1, paddingHorizontal: theme.spacing.lg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 12 },
  missingTitle: { fontSize: 18, fontWeight: "600", color: theme.colors.text },
  missingBody: { fontSize: 14, color: theme.colors.textSecondary, marginBottom: 8 },
  previewCard: { alignItems: "center", paddingVertical: 24, marginTop: theme.spacing.md, gap: 12 },
  docName: { fontSize: 18, fontWeight: "600", color: theme.colors.text, textAlign: "center" },
  detailsCard: { marginTop: theme.spacing.md },
  sectionTitle: { fontSize: 15, fontWeight: "600", color: theme.colors.text, marginBottom: 8 },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  detailLabel: { fontSize: 14, color: theme.colors.textSecondary },
  detailValue: { fontSize: 14, color: theme.colors.text, fontWeight: "500" },
  tagsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: theme.colors.border },
  tagText: { fontSize: 12, color: theme.colors.text },
  action: { marginTop: theme.spacing.md },
});
