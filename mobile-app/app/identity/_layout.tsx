/** Every screen in this group draws its own header row. */

import { Stack } from "expo-router";

export default function IdentityLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
