import { Redirect } from "expo-router";

/**
 * Retired: listed fake sessions ("iPhone 14 Pro, New York"), reported "Password changed successfully" without calling anything, and kept biometric/2FA switches in unsaved local state. The real controls live in Privacy & Security.
 */
export default function ProfileSecurityRedirect() {
  return <Redirect href="/settings/privacy" />;
}
