/**
 * Profile — the signed-in user's real details, saved via PATCH /api/profile
 * (authStore.updateProfile), including the mailing address letters are sent
 * from.
 *
 * Replaces a screen that pre-filled "John Doe / john.doe@example.com / 123
 * Main Street" for every user, whose Save did nothing, and whose "Delete
 * Account" button had no handler. Deletion lives in Privacy & Security.
 */
import React, { useEffect, useRef, useState } from "react";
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

// Every dispute and goodwill letter is signed with this name and carries this
// address as its return address (ADR-0019).
const ADDRESS_HELP =
  "Used as the return address on your goodwill and dispute letters, which are signed with the name above.";

export default function ProfileSettingsScreen() {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const heldName = user?.name ?? "";
  const heldPhone = user?.phone ?? "";
  const heldAddress = user?.address ?? "";
  const [name, setName] = useState(heldName);
  const [phone, setPhone] = useState(heldPhone);
  const [address, setAddress] = useState(heldAddress);
  const [saving, setSaving] = useState(false);

  // A value the store learns replaces a field only while the user has not
  // edited it: what they are typing is theirs until they save or leave.
  const shown = useRef({ name: heldName, phone: heldPhone, address: heldAddress });
  useEffect(() => {
    const before = shown.current;
    shown.current = { name: heldName, phone: heldPhone, address: heldAddress };
    setName((typed) => (typed === before.name ? heldName : typed));
    setPhone((typed) => (typed === before.phone ? heldPhone : typed));
    setAddress((typed) => (typed === before.address ? heldAddress : typed));
  }, [heldName, heldPhone, heldAddress]);

  // Both sides trimmed: spaces the server kept around a value are not an edit.
  const dirty =
    name.trim() !== (user?.name ?? "").trim() ||
    phone.trim() !== (user?.phone ?? "").trim() ||
    address.trim() !== (user?.address ?? "").trim();

  const save = async () => {
    if (!name.trim()) {
      Alert.alert("Name required", "Please enter your name.");
      return;
    }
    setSaving(true);
    try {
      const saved = { name: name.trim(), phone: phone.trim(), address: address.trim() };
      await updateProfile(saved);
      // The form shows what was saved.
      setName(saved.name);
      setPhone(saved.phone);
      setAddress(saved.address);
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
            <Input
              label="Mailing address"
              value={address}
              onChangeText={setAddress}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              autoComplete="street-address"
              textContentType="fullStreetAddress"
              accessibilityLabel="Mailing address"
              accessibilityHint={ADDRESS_HELP}
            />
            <Text style={styles.help}>{ADDRESS_HELP}</Text>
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
