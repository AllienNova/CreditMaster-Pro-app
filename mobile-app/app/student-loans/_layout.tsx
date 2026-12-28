/** Every screen in this group draws its own header row. */

import { Stack } from "expo-router";

export default function StudentLoansLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
