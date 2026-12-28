/** The next-payday card and the spending summary: only what the server sent. */

import React from "react";
import { router } from "expo-router";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { PaydayCountdown } from "../../components/financial/PaydayCountdown";
import { SpendingOverview } from "../../components/financial/SpendingOverview";

const payday = {
  daysUntilPayday: 5,
  nextPayDate: "2026-08-14",
  expectedAmount: 2150,
  sourceName: "City Schools",
};

describe("PaydayCountdown", () => {
  it.each([
    [5, "Expected in 5 days"],
    [1, "Expected in 1 day"],
    [0, "Expected today"],
  ])("%s days away reads '%s'", (daysUntilPayday, text) => {
    render(
      <PaydayCountdown
        payday={{ ...payday, daysUntilPayday }}
        failed={false}
        onRetry={jest.fn()}
      />,
    );
    fireEvent.press(screen.getByText(text));
    expect(router.push).toHaveBeenCalledWith("/financial/income");
  });

  it("leads from no payday to linking an account", () => {
    render(
      <PaydayCountdown payday={null} failed={false} onRetry={jest.fn()} />,
    );
    fireEvent.press(screen.getByText("Link an account"));
    expect(router.push).toHaveBeenCalledWith("/financial/accounts");
  });

  it("offers a retry after a failed read", () => {
    const onRetry = jest.fn();
    render(<PaydayCountdown payday={null} failed onRetry={onRetry} />);
    fireEvent.press(screen.getByText("Try again"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("SpendingOverview", () => {
  const categories = [
    { name: "Groceries", value: 300, color: "#22C55E", percentage: 100 },
  ];

  it("names last month's figure as a whole month", () => {
    render(
      <SpendingOverview
        totalSpent={300}
        lastMonthSpent={900}
        categories={categories}
      />,
    );
    expect(screen.getByText("All of last month: $900")).toBeTruthy();
  });

  it("claims nothing about last month when it is unknown", () => {
    render(
      <SpendingOverview
        totalSpent={300}
        lastMonthSpent={null}
        categories={categories}
      />,
    );
    expect(screen.queryByText(/last month/i)).toBeNull();
    expect(screen.queryByText(/%.*(less|more)/)).toBeNull();
  });
});
