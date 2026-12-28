/**
 * The reader's own tax documents: upload, check the amounts, delete.
 *
 * There is no download. The server reads the amounts from an upload and does
 * not keep the file, so there is nothing to open.
 */

import React, { useCallback, useEffect, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import { Button } from "../../src/components/Button";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { API_BASE_URL } from "../../src/services/api/client";
import { taxDocumentsApi, type TaxDocument } from "../../src/services/api/tax";
import { supabase } from "../../src/services/supabase";
import { Choice, FigureRow, LOAD_ERROR, taxStyles } from "./index";

const TITLE = "Tax documents";
const YEARS_SHOWN = 4;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  w2: "W-2",
  "1099_div": "1099-DIV",
  "1099_int": "1099-INT",
  "1099_b": "1099-B",
  "1099_nec": "1099-NEC",
  "1099_misc": "1099-MISC",
  "1099_r": "1099-R",
  "1099_g": "1099-G",
  "1099_ssa": "SSA-1099",
  k1: "Schedule K-1",
  "1098": "1098",
  "1098_e": "1098-E",
  "1098_t": "1098-T",
  "5498": "5498",
  charitable_receipt: "Donation receipt",
  medical_receipt: "Medical receipt",
  property_tax: "Property tax statement",
  business_expense: "Business receipt",
};

const formatExactMoney = (amount: number) =>
  amount.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Amounts only: names and tax ID numbers do not belong on a list. */
function readAmounts(document: TaxDocument): [string, number][] {
  const fields = document.extractedData?.fields;
  if (typeof fields !== "object" || fields === null) return [];
  return Object.entries(fields)
    .filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && !/rate|percent|year/i.test(entry[0]),
    )
    .map(([key, value]) => [
      key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()),
      value,
    ]);
}

/**
 * Sends the file with the reader's token. The shared client always sets a JSON
 * content type, which would leave the server unable to read the form.
 */
async function uploadFile(
  file: DocumentPicker.DocumentPickerAsset,
  taxYear: number,
): Promise<string | null> {
  const form = new FormData();
  form.append("file", {
    uri: file.uri,
    name: file.name,
    type: file.mimeType ?? "application/pdf",
  } as unknown as Blob);
  form.append("taxYear", String(taxYear));
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return "Sign in again to upload a document.";
    const response = await fetch(`${API_BASE_URL}/tax/documents/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${data.session.access_token}` },
      body: form,
    });
    if (response.ok) return null;
    const body = await response.json().catch(() => ({}));
    return body.message ?? body.error ?? LOAD_ERROR;
  } catch {
    return LOAD_ERROR;
  }
}

export default function TaxDocumentsScreen() {
  const [thisYear] = useState(() => new Date().getFullYear());
  const [year, setYear] = useState(thisYear);
  const [documents, setDocuments] = useState<TaxDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const load = useCallback(async () => {
    setDocuments(null);
    setError(null);
    const response = await taxDocumentsApi.getAll(year);
    if (response.success && response.data) {
      setDocuments(response.data.documents);
    } else setError(response.error?.message ?? LOAD_ERROR);
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  const upload = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/png", "image/jpeg"],
      copyToCacheDirectory: true,
    });
    const file = picked.assets?.[0];
    if (picked.canceled || !file) return;
    if (file.size && file.size > MAX_FILE_BYTES) {
      Alert.alert("File too large", "Choose a file smaller than 10 MB.");
      return;
    }
    setIsUploading(true);
    const failure = await uploadFile(file, year);
    setIsUploading(false);
    if (failure) Alert.alert("Not uploaded", failure);
    else await load();
  };

  const confirmAmounts = async (document: TaxDocument) => {
    const response = await taxDocumentsApi.verify(document.id);
    if (response.success) await load();
    else Alert.alert("Not saved", response.error?.message ?? LOAD_ERROR);
  };

  const confirmDelete = (document: TaxDocument) =>
    Alert.alert(
      "Delete this document?",
      `${document.documentName} will be removed. You cannot undo this.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const response = await taxDocumentsApi.delete(document.id);
            if (response.success) await load();
            else {
              Alert.alert("Not deleted", response.error?.message ?? LOAD_ERROR);
            }
          },
        },
      ],
    );

  if (error) {
    return <ScreenError title={TITLE} message={error} onRetry={load} />;
  }
  if (!documents) {
    return <ScreenLoading title={TITLE} message="Loading documents" />;
  }

  return (
    <SafeAreaView style={taxStyles.screen} edges={["top"]}>
      <ScreenHeader title={TITLE} />
      <ScrollView contentContainerStyle={taxStyles.content}>
        <View style={taxStyles.card}>
          <Text style={taxStyles.label}>Tax year</Text>
          {Array.from({ length: YEARS_SHOWN }, (_, i) => thisYear - i).map(
            (option) => (
              <Choice
                key={option}
                role="radio"
                label={String(option)}
                selected={option === year}
                onPress={() => setYear(option)}
              />
            ),
          )}
        </View>
        <View style={taxStyles.card}>
          <Text style={taxStyles.muted}>
            Upload a W-2, 1099, 1098 or receipt as a PDF or photo. We keep the
            amounts we read from it, not the file, so keep your own copy.
          </Text>
          <Button
            title={isUploading ? "Reading your document" : "Upload a document"}
            loading={isUploading}
            disabled={isUploading}
            onPress={upload}
          />
        </View>
        {documents.length === 0 && (
          <View style={taxStyles.card}>
            <Text accessibilityRole="header" style={taxStyles.heading}>
              No documents for {year}
            </Text>
            <Text style={taxStyles.muted}>
              Documents you upload for {year} will be listed here.
            </Text>
          </View>
        )}
        {documents.map((document) => (
          <DocumentCard
            key={document.id}
            document={document}
            onConfirm={() => confirmAmounts(document)}
            onDelete={() => confirmDelete(document)}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function DocumentCard({
  document,
  onConfirm,
  onDelete,
}: {
  document: TaxDocument;
  onConfirm: () => void;
  onDelete: () => void;
}) {
  const amounts = readAmounts(document);
  const type = DOCUMENT_TYPE_LABELS[document.documentType];
  return (
    <View style={taxStyles.card}>
      <Text accessibilityRole="header" style={taxStyles.heading}>
        {document.documentName}
      </Text>
      <Text style={taxStyles.muted}>
        {type ?? "Type not recognized"}, uploaded{" "}
        {new Date(document.createdAt).toLocaleDateString()}.{" "}
        {document.isVerified ? "No check needed" : "Needs a check"}
      </Text>
      {amounts.length === 0 && (
        <Text style={taxStyles.muted}>
          We could not read any amounts from this document.
        </Text>
      )}
      {amounts.map(([label, value]) => (
        <FigureRow key={label} label={label} value={formatExactMoney(value)} />
      ))}
      <View style={taxStyles.actions}>
        {!document.isVerified && amounts.length > 0 && (
          <Button
            title="Amounts are right"
            accessibilityLabel={`Amounts are right for ${document.documentName}`}
            variant="outline"
            size="sm"
            onPress={onConfirm}
          />
        )}
        <Button
          title="Delete"
          accessibilityLabel={`Delete ${document.documentName}`}
          variant="outline"
          size="sm"
          onPress={onDelete}
        />
      </View>
    </View>
  );
}
