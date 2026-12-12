/**
 * The shared parts of the strategy and template letter forms (ADR-0020): they
 * render what the server declares, and say what happened to a letter.
 */
import React from "react";
import { AccessibilityInfo, Alert, Share } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import {
  AccountLast4Field,
  BureauChoice,
  ConfirmLeaveWhileWriting,
  LetterActions,
  LetterInputFields,
  alertLetterNotWritten,
  givenValues,
  isAccountLast4,
  requiredInputsGiven,
} from "../LetterForm";

const mockSetString = jest.fn();
jest.mock("expo-clipboard", () => ({
  setStringAsync: (...args: unknown[]) => mockSetString(...args),
}));

type BeforeRemove = (event: { preventDefault: () => void; data: { action: unknown } }) => void;
const mockAddListener = jest.fn();
const mockRemoveListener = jest.fn();
const mockDispatch = jest.fn();
let mockScreenOptions: { gestureEnabled?: boolean } | undefined;
jest.mock("expo-router", () => ({
  useNavigation: () => ({
    addListener: (event: string, listener: BeforeRemove) => {
      mockAddListener(event, listener);
      return () => mockRemoveListener(listener);
    },
    dispatch: (action: unknown) => mockDispatch(action),
  }),
  Stack: {
    Screen: ({ options }: { options: { gestureEnabled?: boolean } }) => {
      mockScreenOptions = options;
      return null;
    },
  },
}));

const INPUTS = [
  { key: "COLLECTOR_NAME", label: "The collection agency", maxLength: 120, required: true },
  { key: "EVIDENCE", label: "What you have to show it", maxLength: 2000, required: false },
];

describe("the declared inputs", () => {
  it("renders each input under its own label, with its limit, and marks the optional one", () => {
    render(<LetterInputFields inputs={INPUTS} values={{}} onChange={jest.fn()} />);

    const collector = screen.getByLabelText("The collection agency");
    // A screen reader hears "optional", as the screen shows it.
    const evidence = screen.getByLabelText("What you have to show it, optional");
    expect(collector.props.maxLength).toBe(120);
    expect(collector.props.multiline).toBe(false);
    expect(evidence.props.maxLength).toBe(2000);
    expect(evidence.props.multiline).toBe(true);
    expect(screen.getAllByText("Optional")).toHaveLength(1);
  });

  it("holds every value while a letter is being written from them", () => {
    const onChange = jest.fn();
    render(<LetterInputFields inputs={INPUTS} values={{}} onChange={onChange} disabled />);

    fireEvent.changeText(screen.getByLabelText("The collection agency"), "Acme");

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("The collection agency").props.accessibilityState).toEqual({ disabled: true });
  });

  it("reports what is typed against the input's key", () => {
    const onChange = jest.fn();
    render(<LetterInputFields inputs={INPUTS} values={{ COLLECTOR_NAME: "Acme" }} onChange={onChange} />);

    expect(screen.getByLabelText("The collection agency").props.value).toBe("Acme");
    fireEvent.changeText(screen.getByLabelText("What you have to show it, optional"), "A receipt");

    expect(onChange).toHaveBeenCalledWith("EVIDENCE", "A receipt");
  });

  it("is complete only when every required input holds more than blanks", () => {
    expect(requiredInputsGiven(INPUTS, {})).toBe(false);
    expect(requiredInputsGiven(INPUTS, { COLLECTOR_NAME: "   " })).toBe(false);
    expect(requiredInputsGiven(INPUTS, { COLLECTOR_NAME: "Acme" })).toBe(true);
  });

  it("sends trimmed values and leaves blank ones out", () => {
    expect(givenValues(INPUTS, { COLLECTOR_NAME: "  Acme ", EVIDENCE: "  ", STRAY: "x" })).toEqual({
      COLLECTOR_NAME: "Acme",
    });
  });
});

describe("the bureau", () => {
  it("offers the three bureaus as radio buttons and reports the one chosen", () => {
    const onChange = jest.fn();
    render(<BureauChoice value="equifax" onChange={onChange} label="Which bureau is it to?" />);

    expect(screen.getByLabelText("Which bureau is it to?").props.accessibilityRole).toBe("radiogroup");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByLabelText("Equifax").props.accessibilityState).toEqual({ checked: true, disabled: false });
    expect(screen.getByLabelText("Experian").props.accessibilityState).toEqual({ checked: false, disabled: false });
    fireEvent.press(screen.getByLabelText("TransUnion"));

    expect(onChange).toHaveBeenCalledWith("transunion");
  });

  it("holds the bureau while a letter is being written to it", () => {
    const onChange = jest.fn();
    render(<BureauChoice value="equifax" onChange={onChange} label="Which bureau is it to?" disabled />);

    fireEvent.press(screen.getByLabelText("TransUnion"));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("TransUnion").props.accessibilityState).toEqual({ checked: false, disabled: true });
  });
});

describe("the account's last four digits", () => {
  it("keeps only digits", () => {
    const onChange = jest.fn();
    render(<AccountLast4Field value="" onChange={onChange} />);

    fireEvent.changeText(screen.getByLabelText("The last four digits of the account number, optional"), "12-3a4");

    expect(onChange).toHaveBeenCalledWith("1234");
  });

  it("holds the digits while a letter is being written", () => {
    const onChange = jest.fn();
    render(<AccountLast4Field value="" onChange={onChange} disabled />);

    fireEvent.changeText(screen.getByLabelText("The last four digits of the account number, optional"), "1234");

    expect(onChange).not.toHaveBeenCalled();
  });

  it("asks for all four digits only when some, but not four, are given", () => {
    const { rerender } = render(<AccountLast4Field value="12" onChange={jest.fn()} />);
    expect(screen.getByText("Enter all four digits, or leave it empty.")).toBeTruthy();

    rerender(<AccountLast4Field value="1234" onChange={jest.fn()} />);
    expect(screen.queryByText("Enter all four digits, or leave it empty.")).toBeNull();

    rerender(<AccountLast4Field value="" onChange={jest.fn()} />);
    expect(screen.queryByText("Enter all four digits, or leave it empty.")).toBeNull();
  });

  it("accepts nothing or exactly four digits", () => {
    expect(isAccountLast4("")).toBe(true);
    expect(isAccountLast4("1234")).toBe(true);
    expect(isAccountLast4("123")).toBe(false);
    expect(isAccountLast4("12345")).toBe(false);
  });
});

describe("a letter not written", () => {
  it("offers the profile when the profile cannot sign the letter", () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const openProfile = jest.fn();

    alertLetterNotWritten({ written: false, reason: "profile_incomplete", message: "Add your address." }, openProfile);

    expect(alert).toHaveBeenCalledWith("Add your name and address", "Add your address.", expect.any(Array));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === "Open Profile")?.onPress?.();
    expect(openProfile).toHaveBeenCalledTimes(1);
  });

  it.each(["failed", "timed_out"] as const)("passes on the message when it %s", (reason) => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    alertLetterNotWritten({ written: false, reason, message: "The route's words." }, jest.fn());

    expect(alert).toHaveBeenCalledWith("Letter not written", "The route's words.");
  });

  it("says nothing for a letter written, or a request made while another was on its way", () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    alertLetterNotWritten({ written: true, letter: "L" }, jest.fn());
    alertLetterNotWritten({ written: false, reason: "in_progress" }, jest.fn());

    expect(alert).not.toHaveBeenCalled();
  });
});

describe("sharing and copying a letter", () => {
  it("shares the letter itself", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
    render(<LetterActions letter="THE LETTER" />);

    fireEvent.press(screen.getByText("Share Letter"));

    await waitFor(() => expect(share).toHaveBeenCalledWith({ message: "THE LETTER" }));
  });

  it("says so when the letter cannot be shared", async () => {
    jest.spyOn(Share, "share").mockRejectedValue(new Error("No activity found"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    render(<LetterActions letter="THE LETTER" />);

    fireEvent.press(screen.getByText("Share Letter"));

    await waitFor(() => expect(alert).toHaveBeenCalledWith("Could not share the letter", expect.any(String)));
  });

  it("says the letter was copied only once the clipboard holds it", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    let resolve!: (copied: boolean) => void;
    mockSetString.mockReturnValueOnce(new Promise<boolean>((r) => (resolve = r)));
    render(<LetterActions letter="THE LETTER" />);

    fireEvent.press(screen.getByText("Copy Letter"));
    expect(mockSetString).toHaveBeenCalledWith("THE LETTER");
    expect(screen.queryByText("Letter copied.")).toBeNull();
    await act(async () => resolve(true));

    expect(screen.getByText("Letter copied.")).toBeTruthy();
    expect(announce).toHaveBeenCalledWith("Letter copied");
  });

  it.each([
    ["answers that it did not copy", () => mockSetString.mockResolvedValueOnce(false)],
    ["fails", () => mockSetString.mockRejectedValueOnce(new Error("denied"))],
  ])("says the letter was not copied when the clipboard %s", async (_label, arrange) => {
    jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    arrange();
    render(<LetterActions letter="THE LETTER" />);

    fireEvent.press(screen.getByText("Copy Letter"));

    expect(await screen.findByText("Could not copy the letter. Select it on screen to copy it.")).toBeTruthy();
    expect(screen.queryByText("Letter copied.")).toBeNull();
  });
});

describe("leaving while a paid letter is being written", () => {
  beforeEach(() => {
    mockScreenOptions = undefined;
  });

  function leave(): { preventDefault: jest.Mock; action: { type: string } } {
    const listener = mockAddListener.mock.calls[0][1] as BeforeRemove;
    const preventDefault = jest.fn();
    const action = { type: "GO_BACK" };
    act(() => listener({ preventDefault, data: { action } }));
    return { preventDefault, action };
  }

  it("asks first, keeps the screen when told to stay, and leaves when told to leave", () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    render(<ConfirmLeaveWhileWriting writing />);

    expect(mockAddListener).toHaveBeenCalledWith("beforeRemove", expect.any(Function));
    const { preventDefault, action } = leave();

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      "Your letter is still being written",
      "If you leave now, the letter still uses your credits and you won't see it.",
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0][2] as { text: string; style?: string; onPress?: () => void }[];
    expect(buttons.map((b) => [b.text, b.style])).toEqual([
      ["Stay", "cancel"],
      ["Leave", "destructive"],
    ]);
    buttons[0].onPress?.();
    expect(mockDispatch).not.toHaveBeenCalled();
    buttons[1].onPress?.();
    expect(mockDispatch).toHaveBeenCalledWith(action);
  });

  it("turns the iOS back swipe off, which cannot ask, until the letter is written", () => {
    const { rerender } = render(<ConfirmLeaveWhileWriting writing />);
    expect(mockScreenOptions).toEqual({ gestureEnabled: false });

    rerender(<ConfirmLeaveWhileWriting writing={false} />);

    expect(mockScreenOptions).toEqual({ gestureEnabled: true });
    expect(mockRemoveListener).toHaveBeenCalledTimes(1);
  });

  it("asks nothing while nothing is being written", () => {
    render(<ConfirmLeaveWhileWriting writing={false} />);

    expect(mockAddListener).not.toHaveBeenCalled();
    expect(mockScreenOptions).toEqual({ gestureEnabled: true });
  });
});
