/**
 * Privacy & Security — every control here is real.
 *
 * Replaces a screen whose switches were all local useState (biometric "on"
 * by default but never enforced; 2FA "enabled" by an Alert; analytics opted-in
 * by default) and whose "Download your data" promised an email that no code
 * sends.
 *
 *  - Biometric unlock: biometricService + SecureStore, enforced by BiometricGate
 *  - Two-step verification: managed on the web, where enrolment exists
 *  - Data consents: /api/privacy/consent, default OFF until granted
 *  - Export: /api/privacy/export, saved as a JSON file and handed to the
 *    share sheet (a message this size fails Android's share limit), then
 *    deleted from the device
 *  - Delete: /api/privacy/delete with the literal "DELETE" confirmation; the
 *    answer is read for what is left (erasureOutcome)
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { Card } from "../../src/components/Card";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { useBiometricSetting } from "../../src/hooks/useBiometricSetting";
import {
  privacyApi,
  currentConsents,
  DEFAULT_CONSENTS,
  type ConsentState,
  type ConsentType,
} from "../../src/services/api/privacy";
import { erasureOutcome, settingsApi, userProfileApi } from "../../src/services/api/user";
import { useAuthStore } from "../../src/store/authStore";
import { openExternalUrl } from "../../src/utils/openExternalUrl";
import { WEB_BASE, WEB_LINKS } from "../../src/constants/web";

const CONSENTS: Array<{ type: ConsentType; title: string; description: string }> = [
  {
    type: "ai_processing",
    title: "AI-powered insights",
    description: "Let our AI analyze your accounts for coaching and suggestions",
  },
  {
    type: "analytics",
    title: "Product analytics",
    description: "Share anonymized usage data to help us improve",
  },
  {
    type: "marketing",
    title: "Product news & offers",
    description: "Emails about new features and relevant offers",
  },
  {
    type: "data_sharing",
    title: "Share data with partners",
    description: "Anonymized matching with financial products. We never sell your data.",
  },
];

export default function PrivacySettingsScreen() {
  const biometric = useBiometricSetting();
  const logout = useAuthStore((s) => s.logout);
  const [consents, setConsents] = useState<ConsentState>(DEFAULT_CONSENTS);
  const [consentStatus, setConsentStatus] = useState<"loading" | "ready" | "error">("loading");
  // One entry per consent type being saved: a type's switch stays disabled
  // until its own request ends, so its saves reach the ledger in order.
  const [pending, setPending] = useState<ReadonlySet<ConsentType>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const dataDeleted = useRef(false);

  const loadConsents = useCallback(async () => {
    setConsentStatus("loading");
    const res = await privacyApi.getConsents();
    if (res.success && res.data) {
      setConsents(currentConsents(res.data.consents ?? []));
      setConsentStatus("ready");
    } else {
      setConsentStatus("error");
    }
  }, []);

  useEffect(() => {
    void loadConsents();
  }, [loadConsents]);

  const toggleConsent = async (type: ConsentType) => {
    const granted = !consents[type];
    setPending((p) => new Set(p).add(type));
    setConsents((c) => ({ ...c, [type]: granted }));
    const res = await privacyApi.setConsent(type, granted);
    setPending((p) => {
      const next = new Set(p);
      next.delete(type);
      return next;
    });
    if (!res.success) {
      setConsents((c) => ({ ...c, [type]: !granted }));
      Alert.alert("Not saved", "We couldn't save that preference. Please try again.");
    }
  };

  const toggleBiometric = async (next: boolean) => {
    const ok = await biometric.setEnabled(next);
    if (!ok && next) {
      Alert.alert(
        "Not turned on",
        `${biometric.label} couldn't be verified, so it stays off.`,
      );
    }
  };

  const exportData = async () => {
    setExporting(true);
    const res = await settingsApi.exportData("json");
    setExporting(false);
    if (!res.success) {
      Alert.alert("Export failed", "We couldn't prepare your export. Please try again later.");
      return;
    }
    const dir = FileSystem.cacheDirectory;
    if (!dir || !(await Sharing.isAvailableAsync())) {
      Alert.alert("Couldn't share your export", "This device can't share files.");
      return;
    }
    const file = `${dir}fynvita-data-export-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      await FileSystem.writeAsStringAsync(file, JSON.stringify(res.data, null, 2));
      await Sharing.shareAsync(file, {
        mimeType: "application/json",
        UTI: "public.json",
        dialogTitle: "Fynvita data export",
      });
    } catch {
      Alert.alert(
        "Couldn't share your export",
        "Your export is ready, but this device couldn't open the share sheet with it. Please try again.",
      );
    } finally {
      // The export holds everything we know about the user: no copy stays on
      // the device once the share sheet has taken it.
      await FileSystem.deleteAsync(file, { idempotent: true }).catch((err: unknown) => {
        if (__DEV__) console.warn("The data export file could not be deleted", err);
      });
    }
  };

  const confirmDelete = () => {
    Alert.alert(
      "Delete your account?",
      "This permanently deletes your account, linked accounts, disputes and documents. It cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete permanently",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            const outcome = erasureOutcome(await userProfileApi.deleteAccount("DELETE"));
            setDeleting(false);
            if (outcome === "deleted") {
              await logout();
              router.replace("/(auth)/login");
              return;
            }
            if (outcome === "unconfirmed") {
              // Deleting again could meet the 401 of an account already
              // erased and call it a refusal: sign out, and let signing in tell.
              Alert.alert(
                "Couldn't confirm",
                "We couldn't confirm whether your account was deleted, so you've been signed out. Sign in again to check: if you still can, your account wasn't deleted, and you can delete it from Privacy & Security.",
              );
              await logout();
              return;
            }
            // Once the data is gone, a refused attempt to finish does not bring it back.
            if (outcome === "partial" || dataDeleted.current) {
              dataDeleted.current = true;
              Alert.alert(
                "Not finished",
                "Your data was deleted, but your sign-in couldn't be closed. Tap Delete account again to finish, or contact support.",
              );
              return;
            }
            Alert.alert(
              "Not deleted",
              "Your account was not deleted, and nothing was removed. Please try again, or contact support if this keeps happening.",
            );
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Privacy & Security" />
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          Security
        </Text>
        <Card style={styles.card}>
          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>{biometric.label}</Text>
              <Text style={styles.settingDescription}>
                {biometric.available
                  ? "Require it to open Fynvita"
                  : "Not set up on this device. Add Face ID or a fingerprint in your device settings first."}
              </Text>
            </View>
            {biometric.loading ? (
              <ActivityIndicator />
            ) : (
              <Switch
                value={biometric.enabled}
                onValueChange={(v) => void toggleBiometric(v)}
                disabled={!biometric.available}
                accessibilityLabel={biometric.label}
                trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
              />
            )}
          </View>
          <View style={styles.divider} />
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => void openExternalUrl(`${WEB_BASE}/settings/security`)}
            accessibilityRole="link"
            accessibilityLabel="Two-step verification and password"
            accessibilityHint="Opens your security settings in the browser"
          >
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>Two-step verification & password</Text>
              <Text style={styles.settingDescription}>
                Set up an authenticator app or change your password
              </Text>
            </View>
            <Ionicons name="open-outline" size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </Card>

        <Text style={styles.sectionTitle} accessibilityRole="header">
          How we use your data
        </Text>
        <Card style={styles.card}>
          {consentStatus === "loading" && <ActivityIndicator style={{ padding: 16 }} />}
          {consentStatus === "error" && (
            <TouchableOpacity
              onPress={() => void loadConsents()}
              style={styles.linkRow}
              accessibilityRole="button"
            >
              <Text style={styles.errorText}>
                Couldn&apos;t load your preferences. Tap to retry.
              </Text>
            </TouchableOpacity>
          )}
          {consentStatus === "ready" &&
            CONSENTS.map((c, i) => (
              <View key={c.type}>
                {i > 0 && <View style={styles.divider} />}
                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingTitle}>{c.title}</Text>
                    <Text style={styles.settingDescription}>{c.description}</Text>
                  </View>
                  <Switch
                    value={consents[c.type]}
                    onValueChange={() => void toggleConsent(c.type)}
                    disabled={pending.has(c.type)}
                    accessibilityLabel={c.title}
                    trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
                  />
                </View>
              </View>
            ))}
        </Card>

        <Text style={styles.sectionTitle} accessibilityRole="header">
          Your data
        </Text>
        <Card style={styles.card}>
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => void exportData()}
            disabled={exporting}
            accessibilityRole="button"
            accessibilityLabel="Download your data"
          >
            <Ionicons name="download-outline" size={20} color={theme.colors.primary} />
            <Text style={styles.dataText}>
              {exporting ? "Preparing export…" : "Download your data"}
            </Text>
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => void openExternalUrl(WEB_LINKS.privacyPolicy)}
            accessibilityRole="link"
            accessibilityLabel="Privacy Policy"
            accessibilityHint="Opens in your browser"
          >
            <Ionicons name="document-text-outline" size={20} color={theme.colors.primary} />
            <Text style={styles.dataText}>Privacy Policy</Text>
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity
            style={styles.linkRow}
            onPress={confirmDelete}
            disabled={deleting}
            accessibilityRole="button"
            accessibilityLabel="Delete account"
          >
            <Ionicons name="trash-outline" size={20} color="#B91C1C" />
            <Text style={[styles.dataText, { color: "#B91C1C" }]}>
              {deleting ? "Deleting…" : "Delete account"}
            </Text>
          </TouchableOpacity>
        </Card>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1, paddingHorizontal: theme.spacing.lg },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing.sm,
    textTransform: "uppercase",
  },
  card: { padding: 0, overflow: "hidden" },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    minHeight: 64,
    gap: 12,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    minHeight: 56,
    gap: 12,
  },
  settingInfo: { flex: 1 },
  settingTitle: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  settingDescription: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  dataText: { flex: 1, fontSize: 16, color: theme.colors.text },
  errorText: { fontSize: 14, color: "#B91C1C" },
  divider: { height: 1, backgroundColor: theme.colors.border, marginLeft: 16 },
});
