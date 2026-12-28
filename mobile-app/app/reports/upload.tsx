/**
 * Stores a credit report file in the user's documents
 * (POST /documents/upload). Nothing reads or analyses the file, and the
 * screen says so.
 */

import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { Button } from "../../src/components/Button";
import {
  Heading,
  kit,
  LinkRow,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { documentApi } from "../../src/services/api/user";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = ["application/pdf", "image/png", "image/jpeg"];
const FREE_REPORTS_URL = "https://www.annualcreditreport.com";

function describeSize(bytes: number | undefined): string | null {
  if (!bytes) return null;
  const kilobytes = bytes / 1024;
  return kilobytes < 1024
    ? `${Math.max(1, Math.round(kilobytes))} KB`
    : `${(kilobytes / 1024).toFixed(1)} MB`;
}

export default function UploadReportScreen() {
  const router = useRouter();
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(
    null,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [storedName, setStoredName] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const chooseFile = async () => {
    setProblem(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: FILE_TYPES,
        copyToCacheDirectory: true,
      });
      const asset = picked.assets?.[0];
      if (picked.canceled || !asset) return;
      if (asset.size && asset.size > MAX_FILE_BYTES) {
        setProblem("Choose a file smaller than 10 MB.");
        return;
      }
      setStoredName(null);
      setFile(asset);
    } catch {
      setProblem("The file could not be opened. Try another one.");
    }
  };

  const upload = async () => {
    if (!file) return;
    setProblem(null);
    setIsUploading(true);
    const res = await documentApi.upload(
      {
        uri: file.uri,
        name: file.name,
        type: file.mimeType ?? "application/pdf",
      },
      "credit_report",
    );
    setIsUploading(false);
    if (res.success) {
      setStoredName(file.name);
      setFile(null);
    } else {
      setProblem(res.error?.message ?? "The file was not uploaded. Try again.");
    }
  };

  const size = describeSize(file?.size);
  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Upload Report" />
      <ScrollView contentContainerStyle={kit.content}>
        <Text style={kit.body}>
          Keep a copy of your credit report in your documents. Fynvita stores the
          file. It does not read it, score it or look for errors.
        </Text>

        <View style={kit.card}>
          <Heading>Choose a file</Heading>
          <Text style={kit.muted}>PDF, PNG or JPEG, up to 10 MB.</Text>
          {file ? (
            <Text style={kit.body} accessibilityLiveRegion="polite">
              {size ? `${file.name}, ${size}` : file.name}
            </Text>
          ) : null}
          <Button
            title={file ? "Choose another file" : "Choose a file"}
            variant="outline"
            onPress={() => void chooseFile()}
            disabled={isUploading}
          />
          {file ? (
            <Button
              title="Upload"
              onPress={() => void upload()}
              loading={isUploading}
            />
          ) : null}
          {problem ? (
            <Text
              style={kit.body}
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
            >
              {problem}
            </Text>
          ) : null}
        </View>

        {storedName ? (
          <View style={kit.card}>
            <Text style={kit.body} accessibilityLiveRegion="polite">
              {`${storedName} is stored in your documents.`}
            </Text>
            <Button
              title="See your documents"
              onPress={() => router.push("/documents")}
            />
          </View>
        ) : null}

        <LinkRow
          icon="open-outline"
          title="Get your reports free"
          subtitle="annualcreditreport.com, opens in your browser"
          onPress={() => {
            openExternalUrl(FREE_REPORTS_URL).catch(() =>
              setProblem("Open annualcreditreport.com in your browser."),
            );
          }}
        />
        <LinkRow
          icon="document-text-outline"
          title="Found an error? Draft a dispute letter"
          onPress={() => router.push("/dispute/create")}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
