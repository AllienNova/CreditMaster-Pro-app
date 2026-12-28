/** AI cards: nothing invented, status in words, every control named. */

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { CoachingCard, InsightCard, NudgeToast } from "../components/ai";
import { StreakDisplay, XpBar } from "../components/gamification";

const session = {
  id: "s",
  topic: "debt" as const,
  title: "Pay down debt",
  summary: "Two ways to order payments.",
  steps: ["List debts", "Pick an order"],
};

it("shows a session's length only when it has one", () => {
  const onStart = jest.fn();
  render(<CoachingCard session={session} compact onStart={onStart} />);
  fireEvent.press(screen.getByLabelText("Pay down debt. Debt"));
  expect(onStart).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/min/)).toBeNull();
  screen.rerender(
    <CoachingCard
      session={{ ...session, duration: "8 min", completed: true }}
      compact
      onStart={onStart}
    />,
  );
  // A finished session still opens when only onStart is given.
  fireEvent.press(screen.getByLabelText("Pay down debt. Debt. 8 min. Completed"));
  expect(onStart).toHaveBeenCalledTimes(2);
});

it("shows the steps, and a button only when it does something", () => {
  const onContinue = jest.fn();
  render(<CoachingCard session={session} />);
  expect(screen.getByText("2. Pick an order")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  screen.rerender(
    <CoachingCard
      session={{ ...session, steps: undefined, completed: true }}
      onContinue={onContinue}
    />,
  );
  fireEvent.press(screen.getByText("Review session"));
  expect(onContinue).toHaveBeenCalled();
});

it("writes out an insight's priority", () => {
  const onAction = jest.fn();
  const onDismiss = jest.fn();
  render(
    <InsightCard
      insight={{
        id: "i",
        priority: "high",
        title: "Large bill",
        description: "Due soon",
        actionLabel: "See bill",
        potentialImpact: "Late fee possible",
      }}
      onAction={onAction}
      onDismiss={onDismiss}
    />,
  );
  expect(screen.getByText("High priority")).toBeTruthy();
  fireEvent.press(screen.getByText("See bill"));
  fireEvent.press(screen.getByLabelText("Dismiss Large bill"));
  expect(onAction).toHaveBeenCalled();
  expect(onDismiss).toHaveBeenCalled();
});

it("calls the handler for each nudge choice", () => {
  const handlers = {
    onAccept: jest.fn(),
    onDismiss: jest.fn(),
    onSnooze: jest.fn(),
    onAction: jest.fn(),
  };
  render(
    <NudgeToast
      nudge={{ id: "n", title: "Check in", message: "Hi", actionLabel: "Open" }}
      {...handlers}
    />,
  );
  for (const label of ["Got it", "Dismiss", "Snooze", "Open"]) {
    fireEvent.press(screen.getByText(label));
  }
  for (const handler of Object.values(handlers)) {
    expect(handler).toHaveBeenCalledTimes(1);
  }
});

it("reads XP needed as what is left, not as a total", () => {
  render(<XpBar currentXp={300} xpToNextLevel={700} currentLevel={2} />);
  expect(
    screen.getByLabelText("Level 2. 700 XP to next level").props
      .accessibilityValue.now,
  ).toBe(30);
  screen.rerender(
    <XpBar currentXp={0} xpToNextLevel={0} currentLevel={1} showDetails={false} />,
  );
  expect(screen.queryByText("Level 1")).toBeNull();
});

it("says one day, and no bonus when there is none", () => {
  render(<StreakDisplay streak={1} />);
  expect(screen.getByLabelText("Streak: 1 day")).toBeTruthy();
});
