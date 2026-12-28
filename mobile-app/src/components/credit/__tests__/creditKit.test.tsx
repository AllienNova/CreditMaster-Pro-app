import React from "react";
import { Share, Text } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import {
  bureauName,
  CheckRow,
  ChoiceGroup,
  ExternalLink,
  Field,
  formatDate,
  IconButton,
  LinkRow,
  parseAmount,
  ScreenHeader,
  SwitchRow,
} from "../ScreenKit";
import { ShareableText } from "../ShareableText";
import { WriteFailurePanel } from "../WriteFailurePanel";
import { writeFailure } from "../writeFailure";
import { loanStatusLabel, loanTypeLabel } from "../studentLoanLabels";
import { ScoreGauge } from "../../ScoreGauge";
import { openExternalUrl } from "../../../utils/openExternalUrl";

jest.mock("../../../utils/openExternalUrl", () => ({
  openExternalUrl: jest.fn().mockResolvedValue(true),
}));

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe("formatting", () => {
  it.each([
    ["$1,250.50", 1250.5],
    ["0", 0],
    ["", null],
    ["-5", null],
    ["abc", null],
  ])("reads %j as %j", (typed, amount) => {
    expect(parseAmount(typed)).toBe(amount);
  });

  it("keeps a calendar day and never prints Invalid Date", () => {
    expect(formatDate("2026-03-01")).toBe("Mar 1, 2026");
    expect(formatDate("2026-03-01T12:00:00Z")).toBe("Mar 1, 2026");
    expect(formatDate("soon")).toBe("");
    expect(formatDate(null)).toBe("");
  });

  it("names a bureau, and shows an unknown one as it came", () => {
    expect(bureauName("TRANSUNION")).toBe("TransUnion");
    expect(bureauName("Innovis")).toBe("Innovis");
  });
});

describe("controls", () => {
  it("gives the header a heading role and a labelled way back", () => {
    render(<ScreenHeader title="Credit" />);
    expect(screen.getByRole("header", { name: "Credit" })).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(router.back).toHaveBeenCalled();
  });

  it("uses the screen's own back action, and hides it on a tab root", () => {
    const onBack = jest.fn();
    const { rerender } = render(<ScreenHeader title="A" onBack={onBack} />);
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(onBack).toHaveBeenCalled();
    rerender(<ScreenHeader title="A" hideBack right={<Text>R</Text>} />);
    expect(screen.queryByLabelText("Go back")).toBeNull();
  });

  it("exposes disabled, selected, ticked and switched states", () => {
    const onChange = jest.fn();
    render(
      <>
        <IconButton icon="add" label="Add" onPress={jest.fn()} disabled />
        <ChoiceGroup
          label="Pick"
          options={[
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ]}
          value="a"
          onChange={onChange}
        />
        <CheckRow label="Tick" detail="Why" checked onToggle={jest.fn()} />
        <SwitchRow label="Alerts" value={false} onChange={onChange} />
      </>,
    );
    expect(screen.getByLabelText("Add").props.accessibilityState).toMatchObject(
      { disabled: true },
    );
    expect(screen.getByLabelText("A").props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(
      screen.getByLabelText("Tick. Why").props.accessibilityState,
    ).toMatchObject({ checked: true });
    fireEvent.press(screen.getByLabelText("B"));
    expect(onChange).toHaveBeenLastCalledWith("b");
    fireEvent(screen.getByLabelText("Alerts"), "valueChange", true);
    expect(onChange).toHaveBeenLastCalledWith(true);
  });

  it("reads a row's fact aloud with its title", () => {
    render(
      <LinkRow title="Card" meta="$20" detail="Open" onPress={jest.fn()} />,
    );
    expect(screen.getByLabelText("Card. $20. Open")).toBeTruthy();
  });

  it("opens outside links and says so", () => {
    render(<ExternalLink title="FTC" url="https://consumer.ftc.gov/" />);
    const link = screen.getByRole("link", { name: "FTC" });
    expect(link.props.accessibilityHint).toBe("Opens outside the app");
    fireEvent.press(link);
    expect(openExternalUrl).toHaveBeenCalledWith("https://consumer.ftc.gov/");
  });

  it("ties a field's error to the field", () => {
    render(
      <Field
        label="Name"
        hint="As printed"
        error="Enter a name"
        value=""
        multiline
        onChangeText={jest.fn()}
      />,
    );
    expect(screen.getByLabelText("Name").props.accessibilityHint).toBe(
      "Enter a name",
    );
    expect(screen.queryByText("As printed")).toBeNull();
  });
});

describe("sharing", () => {
  it("shares the text, and says how to copy it when sharing fails", async () => {
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValueOnce({ action: "sharedAction" })
      .mockRejectedValueOnce(new Error("closed"));
    render(<ShareableText title="Letter" text="Dear" />);
    await act(async () => {
      fireEvent.press(screen.getByText("Share or save"));
    });
    expect(share).toHaveBeenCalledWith({ title: "Letter", message: "Dear" });
    expect(screen.queryByText(/could not open sharing/)).toBeNull();
    fireEvent.press(screen.getByText("Share or save"));
    await screen.findByText(/could not open sharing/);
  });
});

describe("why a letter was not written", () => {
  const refusal = (code: string, details?: Record<string, unknown>) => ({
    code,
    message: "raw",
    details,
  });

  it("shows the server's explanation only for a refused request", () => {
    const explained = { error: "Pick an account" };
    expect(writeFailure(refusal("HTTP_400", explained), "Ours").message).toBe(
      "Pick an account",
    );
    expect(writeFailure(refusal("HTTP_500", explained), "Ours").message).toBe(
      "Ours",
    );
    expect(writeFailure(undefined, "Ours")).toEqual({
      message: "Ours",
      needsProfile: false,
    });
  });

  it("sends an incomplete profile to the profile screen", () => {
    const failure = writeFailure(
      refusal("HTTP_422", {
        error: "Add your address",
        reason: "profile_incomplete",
      }),
      "Ours",
    );
    render(<WriteFailurePanel failure={failure} />);
    expect(screen.getByText("Add your address")).toBeTruthy();
    fireEvent.press(screen.getByText("Open your profile"));
    expect(router.push).toHaveBeenCalledWith("/settings/profile");
  });

  it("shows any other failure as an error", () => {
    render(<WriteFailurePanel failure={writeFailure(undefined, "Ours")} />);
    expect(screen.getByText("Ours")).toBeTruthy();
  });
});

it("labels loan types and statuses, known or not", () => {
  expect(loanTypeLabel("federal_plus_parent")).toBe("Parent PLUS");
  expect(loanTypeLabel("private")).toBe("Private");
  expect(loanTypeLabel("")).toBe("Type not recorded");
  expect(loanStatusLabel("in_grace")).toBe("In grace");
  expect(loanStatusLabel("")).toBe("Not recorded");
});

it("reads the score gauge as one labelled image", () => {
  render(<ScoreGauge score={700} />);
  expect(screen.getByLabelText(/^Credit score 700/)).toBeTruthy();
});
