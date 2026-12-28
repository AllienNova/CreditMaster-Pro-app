/**
 * Tax Module Layout
 *
 * Stack navigation for the tax screens
 */

import React from "react";
import { Stack } from "expo-router";

export default function TaxLayout() {
  return (
    <Stack
      // Every tax screen draws its own ScreenHeader: it has a way back even on
      // the first screen of this stack, which the native header does not.
      screenOptions={{ headerShown: false, animation: "slide_from_right" }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: "Tax estimate",
        }}
      />
      <Stack.Screen
        name="scenarios"
        options={{
          title: "Tax what-ifs",
        }}
      />
      <Stack.Screen
        name="calendar"
        options={{
          title: "Tax payment dates",
        }}
      />
      <Stack.Screen
        name="optimizer"
        options={{
          title: "Tax tips",
        }}
      />
      <Stack.Screen
        name="deductions"
        options={{
          title: "Deductions",
        }}
      />
      <Stack.Screen
        name="documents"
        options={{
          title: "Tax documents",
        }}
      />
    </Stack>
  );
}
