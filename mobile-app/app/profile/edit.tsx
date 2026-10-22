import { Redirect } from "expo-router";

/**
 * Retired: pre-filled "John" for every user and saved nothing. Profile editing lives in /settings/profile.
 */
export default function ProfileEditRedirect() {
  return <Redirect href="/settings/profile" />;
}
