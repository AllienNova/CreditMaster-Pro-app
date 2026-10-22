/**
 * Profile — the signed-in user's real details, saved via PATCH /api/profile
 * (authStore.updateProfile).
 *
 * Replaces a screen that pre-filled "John Doe / john.doe@example.com / 123
 * Main Street" for every user, whose Save did nothing, and whose "Delete
 * Account" button had no handler. Deletion lives in Privacy & Security.
 */
import React, { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { Card } from "../../src/components/Card";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { useAuthStore } from "../../src/store/authStore";

export default function ProfileSettingsScreen() {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user?.name ?? "");
    setPhone(user?.phone ?? "");
  }, [user?.name, user?.phone]);

  const dirty = name.trim() !== (user?.name ?? "") || phone.trim() !== (user?.phone ?? "");

  const save = async () => {
    if (!name.trim()) {
      Alert.alert("Name required", "Please enter your name.");
      return;
    }
    setSaving(true);
    try {
      await updateProfile({ name: name.trim(), phone: phone.trim() });
      Alert.alert("Saved", "Your profile has been updated.");
    } catch {
      Alert.alert("Not saved", "We couldn't save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Profile" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView style={styles.scrollView} keyboardShouldPersistTaps="handled">
          <Card style={styles.card}>
            <Input
              label="Full name"
              value={name}
              onChangeText={setName}
              autoComplete="name"
              textContentType="name"
              accessibilityLabel="Full name"
            />
            <Input
              label="Email"
              value={user?.email ?? ""}
              editable={false}
              accessibilityLabel="Email, read only"
            />
            <Text style={styles.help}>
              Your sign-in email. Contact support to change it.
            </Text>
            <Input
              label="Phone"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              accessibilityLabel="Phone"
            />
          </Card>

          <Button
            title={saving ? "Saving…" : "Save changes"}
            onPress={() => void save()}
            disabled={!dirty || saving}
            loading={saving}
            style={styles.save}
          />

          <TouchableOpacity
            style={styles.privacyLink}
            onPress={() => router.push("/settings/privacy")}
            accessibilityRole="button"
            accessibilityLabel="Privacy, data export and account deletion"
          >
            <Ionicons name="shield-outline" size={20} color={theme.colors.textSecondary} />
            <Text style={styles.privacyText}>Privacy, data export & account deletion</Text>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
          </TouchableOpacity>
          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1, paddingHorizontal: theme.spacing.lg },
  card: { marginTop: theme.spacing.md, gap: 4 },
  help: { fontSize: 12, color: theme.colors.textSecondary, marginTop: -4, marginBottom: 12 },
  save: { marginTop: theme.spacing.lg },
  privacyLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    marginTop: theme.spacing.lg,
  },
  privacyText: { flex: 1, fontSize: 15, color: theme.colors.text },
});
