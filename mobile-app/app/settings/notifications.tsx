import { Redirect } from "expo-router";

/**
 * Retired: notification switches held in local state and never saved. The API-backed preferences screen is /settings/notification-preferences.
 */
export default function SettingsNotificationsRedirect() {
  return <Redirect href="/settings/notification-preferences" />;
}
