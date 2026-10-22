import { Redirect } from "expo-router";

/**
 * Retired: a third settings screen whose switches were local state only. Its one real action, account deletion, now lives in Privacy & Security.
 */
export default function ProfileSettingsRedirect() {
  return <Redirect href="/settings" />;
}
