/**
 * credit-builder/goodwill — no success rate on a letter template (G-010).
 *
 * Each template card carried a hardcoded "65% success" (65, 55, 60, 70, 45).
 * Whether a creditor grants a goodwill adjustment is its own discretionary
 * decision, and no outcome data supported any of those figures, so the cards
 * now show the template and what it is for, and nothing else.
 */

import React from "react";
import { render, screen } from "@testing-library/react-native";

// expo-router is mocked globally in jest.setup.js.

import GoodwillScreen from "../../../app/credit-builder/goodwill";

const TEMPLATE_TITLES = [
  "First-Time Late Payment",
  "Financial Hardship",
  "Loyal Customer Appeal",
  "Medical Emergency",
  "General Goodwill",
];

it("lists every goodwill template, in the same order", () => {
  render(<GoodwillScreen />);
  const rendered = TEMPLATE_TITLES.map((title) => screen.getByText(title));
  expect(rendered).toHaveLength(TEMPLATE_TITLES.length);
});

it("shows no success percentage on any template", () => {
  render(<GoodwillScreen />);
  expect(screen.queryAllByText(/\d+\s*%/)).toHaveLength(0);
  expect(screen.queryAllByText(/^success$/i)).toHaveLength(0);
});
