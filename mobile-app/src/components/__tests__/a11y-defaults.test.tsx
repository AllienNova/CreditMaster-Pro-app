/**
 * Shared components carry accessibility semantics so every screen using them
 * is legible to VoiceOver/TalkBack without per-screen work.
 */
import React from "react";
import { render, fireEvent } from "@testing-library/react-native";
import { Button } from "../Button";
import { AlertCard } from "../AlertCard";

jest.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));

describe("Button accessibility", () => {
  it("is a button labelled by its title", () => {
    let pressed = 0;
    const { getByRole } = render(<Button title="Save changes" onPress={() => (pressed += 1)} />);
    const btn = getByRole("button", { name: "Save changes" });
    fireEvent.press(btn);
    expect(pressed).toBe(1);
  });

  it("reports disabled and busy state", () => {
    const { getByRole } = render(<Button title="Pay" onPress={() => {}} loading />);
    const btn = getByRole("button", { name: "Pay" });
    expect(btn.props.accessibilityState).toEqual({ disabled: true, busy: true });
  });

  it("accepts an explicit label", () => {
    const { getByLabelText } = render(
      <Button title="Go" accessibilityLabel="Continue to checkout" onPress={() => {}} />,
    );
    expect(getByLabelText("Continue to checkout")).toBeTruthy();
  });
});

describe("AlertCard accessibility", () => {
  it("announces read state, severity, title and message, and labels dismiss", () => {
    const { getByLabelText } = render(
      <AlertCard
        type="score_change"
        id="a1"
        severity="warning"
        title="Score dropped"
        message="Your score fell 20 points"
        timestamp={new Date().toISOString()}
        onPress={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(
      getByLabelText("Unread. warning alert: Score dropped. Your score fell 20 points"),
    ).toBeTruthy();
    expect(getByLabelText("Dismiss Score dropped")).toBeTruthy();
  });
});
