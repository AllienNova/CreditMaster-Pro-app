import { Stack } from "expo-router";

/** Every screen draws its own header, so a failed load keeps its way back. */
export default function FinancialIntelligenceLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
