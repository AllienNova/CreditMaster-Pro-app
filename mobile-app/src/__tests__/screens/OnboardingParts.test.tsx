/** The birth date rule, and the "what does this mean" popup. */
import React from "react";
import { Alert } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { birthDateProblem, formatBirthDate } from "../../components/onboarding/birthDate";
import { EducationalTooltip } from "../../components/onboarding/EducationalTooltip";

const mockOpen = jest.fn();
jest.mock("../../utils/openExternalUrl", () => ({
  openExternalUrl: (...a: unknown[]) => mockOpen(...a),
}));

const TODAY = new Date(2026, 11, 27);

it.each([
  ["1", "1"],
  ["1227", "12/27"],
  ["12/27/1990", "12/27/1990"],
  ["122719901234", "12/27/1990"],
])("types %s as %s", (typed, shown) => {
  expect(formatBirthDate(typed)).toBe(shown);
});

it.each([
  ["", null],
  ["12/27/2008", null], // 18 today
  ["12/28/2008", /at least 18/],
  ["01/05/2009", /at least 18/],
  ["11/01/1990", null],
  ["12/27", /MM\/DD\/YYYY/],
  ["02/31/1990", /does not exist/],
  ["13/01/1990", /does not exist/],
  ["01/01/1890", /Check the year/],
])("birth date %s", (value, expected) => {
  const problem = birthDateProblem(value, TODAY);
  if (expected) expect(problem).toMatch(expected);
  else expect(problem).toBeNull();
});

describe("EducationalTooltip", () => {
  const show = () => {
    render(
      <EducationalTooltip
        title="Utilization"
        content="How much of your limit you use"
        learnMoreUrl="https://www.consumerfinance.gov"
      />,
    );
    fireEvent.press(screen.getByLabelText("Help: Utilization"));
  };

  it("opens, links out and closes", async () => {
    mockOpen.mockResolvedValue(true);
    show();
    expect(screen.getByRole("header", { name: "Utilization" })).toBeTruthy();
    fireEvent.press(screen.getByRole("link", { name: "Learn more" }));
    expect(mockOpen).toHaveBeenCalledWith("https://www.consumerfinance.gov");
    fireEvent.press(screen.getAllByLabelText(/close/i)[0]);
    await waitFor(() => expect(screen.queryByText("Utilization")).toBeNull());
  });

  it("says where the page is when it cannot be opened", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockOpen.mockRejectedValue(new Error("no browser"));
    show();
    fireEvent.press(screen.getByRole("link", { name: "Learn more" }));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "Could not open the page",
        "https://www.consumerfinance.gov",
      ),
    );
  });
});
