/** Every route a money layout names has a screen file behind it. */

import React from "react";
import fs from "fs";
import path from "path";
import { render } from "@testing-library/react-native";

const mockScreens: { name: string; headerShown?: boolean }[] = [];
let mockOptions: { headerShown?: boolean } | undefined;
jest.mock("expo-router", () => {
  const Stack = (props: {
    children?: unknown;
    screenOptions?: { headerShown?: boolean };
  }) => {
    mockOptions = props.screenOptions;
    return props.children ?? null;
  };
  Stack.Screen = ({
    name,
    options,
  }: {
    name: string;
    options?: { headerShown?: boolean };
  }) => {
    mockScreens.push({ name, headerShown: options?.headerShown });
    return null;
  };
  return { Stack };
});

import FinancialLayout from "../../../app/financial/_layout";
import ToolsLayout from "../../../app/financial-intelligence/_layout";
import InsightsLayout from "../../../app/insights/_layout";

it.each([
  ["financial", FinancialLayout],
  ["financial-intelligence", ToolsLayout],
  ["insights", InsightsLayout],
])("%s", (group, Layout) => {
  mockScreens.length = 0;
  render(<Layout />);
  // Each screen draws its own header, so a native one would be a second title.
  const withNativeHeader = mockScreens.filter(
    ({ headerShown }) => (headerShown ?? mockOptions?.headerShown) !== false,
  );
  expect(withNativeHeader).toEqual([]);
  const missing = mockScreens.filter(
    ({ name }) =>
      !fs.existsSync(path.join(process.cwd(), "app", group, `${name}.tsx`)),
  );
  expect(missing).toEqual([]);
});
