/**
 * dispute/use-strategy: a strategy letter (ADR-0020).
 *
 * The screen asked for a list of fields of its own (seven, for strategies
 * whose prompts read 25), so the prompts went to the model with literal
 * `{PLACEHOLDERS}`; it never asked who a letter to a company went to; and it
 * sent the account number in full. It now renders what the strategy declares:
 * its inputs, its recipient (a bureau, or the company's mailing address) and
 * the account's last four digits. The letter costs credits, so the store sends
 * one request at a time and never queues or retries it.
 */
import React from "react";
import { Alert, Share } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import UseStrategyScreen from "../../../app/dispute/use-strategy";

// What Copy puts on the clipboard (the global mock's function is not a spy).
const mockSetString = jest.fn();
jest.mock("expo-clipboard", () => ({
  setStringAsync: (...args: unknown[]) => mockSetString(...args),
}));

const mockGetStrategy = jest.fn();
jest.mock("../../services/api/disputes", () => ({
  disputeResourcesApi: {
    getStrategy: (...a: unknown[]) => mockGetStrategy(...a),
  },
}));

const mockGenerate = jest.fn();
let mockGenerating = false;
jest.mock("../../store/disputeStore", () => ({
  useDisputeStore: () => ({ generateStrategyLetter: mockGenerate, isGeneratingLetter: mockGenerating }),
}));

let mockStrategyId = "escalation_tactics";
let mockStrategyName = "Strategy";
const mockBack = jest.fn();
const mockNavigate = jest.fn();
// What leaving is checked against: the listeners the screen adds, the options
// it gives its stack screen, and the leaving it lets through.
type BeforeRemove = (event: { preventDefault: () => void; data: { action: unknown } }) => void;
let mockListeners: BeforeRemove[] = [];
let mockScreenOptions: { gestureEnabled?: boolean }[] = [];
const mockDispatch = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockNavigate, back: mockBack }),
  useLocalSearchParams: () => ({ strategyId: mockStrategyId, strategyName: mockStrategyName }),
  useNavigation: () => ({
    addListener: (_event: string, listener: BeforeRemove) => {
      mockListeners = [...mockListeners, listener];
      return () => {
        mockListeners = mockListeners.filter((l) => l !== listener);
      };
    },
    dispatch: (action: unknown) => mockDispatch(action),
  }),
  Stack: {
    Screen: ({ options }: { options: { gestureEnabled?: boolean } }) => {
      mockScreenOptions = [...mockScreenOptions, options];
      return null;
    },
  },
}));

/** What DisputeStrategyDTO carries for a letter to a bureau. */
const BUREAU_STRATEGY = {
  id: "escalation_tactics",
  name: "Multi-Level Escalation",
  description: "Escalate a dispute the bureau verified",
  difficulty: "advanced",
  riskLevel: "medium",
  timeline: "60–90 days",
  steps: [
    { step: 1, title: "Send the escalation letter", description: "Certified mail." },
    { step: 2, title: "Escalate to the CFPB", description: "File a complaint." },
  ],
  letter: {
    recipient: "bureau",
    recipientNameInput: null,
    recipientAddress: null,
    inputs: [
      { key: "DISPUTE_DETAILS", label: "The item you are disputing", maxLength: 1000, required: true },
      { key: "PREVIOUS_RESPONSES", label: "What the bureau answered before", maxLength: 2000, required: false },
    ],
  },
};

/** And for a letter to a company. */
const COMPANY_STRATEGY = {
  ...BUREAU_STRATEGY,
  id: "debt_validation",
  name: "Debt Validation",
  letter: {
    recipient: "collection agency",
    recipientNameInput: "COLLECTOR_NAME",
    recipientAddress: { label: "The collection agency's mailing address", maxLength: 300 },
    inputs: [{ key: "COLLECTOR_NAME", label: "The collection agency", maxLength: 120, required: true }],
  },
};

const LETTER = "Jane Doe\n1 Main St\n\nDear Sir or Madam,\n\nI dispute the item.";

function strategyAnswer(strategy: unknown) {
  return { success: true, data: { strategy } };
}

function writeButton() {
  return screen.getByRole("button", { name: "Write Letter" });
}

const ACCOUNT_LAST4 = "The last four digits of the account number, optional";

function isDisabled(): boolean {
  return writeButton().props.accessibilityState?.disabled === true;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStrategyId = "escalation_tactics";
  mockStrategyName = "Strategy";
  mockGenerating = false;
  mockListeners = [];
  mockScreenOptions = [];
  mockGetStrategy.mockResolvedValue(strategyAnswer(BUREAU_STRATEGY));
  mockGenerate.mockResolvedValue({ written: true, letter: LETTER });
});

describe("a letter to a bureau", () => {
  it("asks for the strategy's own inputs and the bureau, and for no address", async () => {
    render(<UseStrategyScreen />);

    expect(await screen.findByLabelText("The item you are disputing")).toBeTruthy();
    // An optional input says so to a screen reader, as it does on screen.
    expect(screen.getByLabelText("What the bureau answered before, optional")).toBeTruthy();
    expect(screen.getByLabelText("Which bureau is it to?").props.accessibilityRole).toBe("radiogroup");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.queryByLabelText("The collection agency's mailing address")).toBeNull();
    expect(mockGetStrategy).toHaveBeenCalledWith("escalation_tactics");
  });

  it("shows no success percentage for the strategy (G-010)", async () => {
    render(<UseStrategyScreen />);
    await screen.findByLabelText("The item you are disputing");
    expect(screen.queryAllByText(/%\s*success/i)).toHaveLength(0);
  });

  it("writes only once every required input and the bureau are given", async () => {
    render(<UseStrategyScreen />);
    await screen.findByLabelText("The item you are disputing");

    expect(isDisabled()).toBe(true);
    fireEvent.changeText(screen.getByLabelText("The item you are disputing"), "   ");
    fireEvent.press(screen.getByLabelText("Equifax"));
    expect(isDisabled()).toBe(true);
    fireEvent.changeText(screen.getByLabelText("The item you are disputing"), "A late payment");

    expect(isDisabled()).toBe(false);
  });

  it("sends the inputs given, trimmed, optional ones included, and the bureau", async () => {
    render(<UseStrategyScreen />);
    await screen.findByLabelText("The item you are disputing");

    fireEvent.changeText(screen.getByLabelText("The item you are disputing"), "  A late payment ");
    fireEvent.changeText(screen.getByLabelText("What the bureau answered before, optional"), " Verified ");
    fireEvent.press(screen.getByLabelText("Equifax"));
    fireEvent.press(writeButton());

    expect(await screen.findByText(LETTER)).toBeTruthy();
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(mockGenerate).toHaveBeenCalledWith({
      strategyId: "escalation_tactics",
      variables: { DISPUTE_DETAILS: "A late payment", PREVIOUS_RESPONSES: "Verified" },
      bureau: "equifax",
    });
  });
});

describe("a letter to a company", () => {
  beforeEach(() => {
    mockStrategyId = "debt_validation";
    mockGetStrategy.mockResolvedValue(strategyAnswer(COMPANY_STRATEGY));
  });

  it("asks for the company's mailing address instead of a bureau", async () => {
    render(<UseStrategyScreen />);

    expect(await screen.findByLabelText("The collection agency's mailing address")).toBeTruthy();
    expect(screen.getByText("Who it goes to: the collection agency")).toBeTruthy();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("writes only with the address, and sends it in place of a bureau", async () => {
    render(<UseStrategyScreen />);
    await screen.findByLabelText("The collection agency");

    fireEvent.changeText(screen.getByLabelText("The collection agency"), "Acme Recovery");
    expect(isDisabled()).toBe(true);
    fireEvent.changeText(screen.getByLabelText("The collection agency's mailing address"), " PO Box 1\nAustin, TX ");
    expect(isDisabled()).toBe(false);
    fireEvent.press(writeButton());

    await waitFor(() =>
      expect(mockGenerate).toHaveBeenCalledWith({
        strategyId: "debt_validation",
        variables: { COLLECTOR_NAME: "Acme Recovery" },
        recipientAddress: "PO Box 1\nAustin, TX",
      }),
    );
  });
});

describe("the account's last four digits", () => {
  async function fillBureauLetter() {
    render(<UseStrategyScreen />);
    await screen.findByLabelText("The item you are disputing");
    fireEvent.changeText(screen.getByLabelText("The item you are disputing"), "A late payment");
    fireEvent.press(screen.getByLabelText("Experian"));
  }

  it("holds the letter back while only some digits are given", async () => {
    await fillBureauLetter();

    fireEvent.changeText(screen.getByLabelText("The last four digits of the account number, optional"), "12");

    expect(isDisabled()).toBe(true);
  });

  it("sends four digits as the account number", async () => {
    await fillBureauLetter();

    fireEvent.changeText(screen.getByLabelText("The last four digits of the account number, optional"), "1234");
    fireEvent.press(writeButton());

    await waitFor(() =>
      expect(mockGenerate).toHaveBeenCalledWith(expect.objectContaining({ accountNumber: "1234" })),
    );
  });
});

describe("a letter not written", () => {
  async function write() {
    render(<UseStrategyScreen />);
    await screen.findByLabelText("The item you are disputing");
    fireEvent.changeText(screen.getByLabelText("The item you are disputing"), "A late payment");
    fireEvent.press(screen.getByLabelText("Experian"));
    fireEvent.press(writeButton());
  }

  it("offers the profile when the profile cannot sign it", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockGenerate.mockResolvedValue({ written: false, reason: "profile_incomplete", message: "Add your address." });
    await write();

    await waitFor(() => expect(alert).toHaveBeenCalledWith("Add your name and address", "Add your address.", expect.any(Array)));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === "Open Profile")?.onPress?.();
    expect(mockNavigate).toHaveBeenCalledWith("/settings/profile");
  });

  it("passes on the route's words, and keeps the form", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockGenerate.mockResolvedValue({ written: false, reason: "failed", message: "The item you are disputing must be 1000 characters or fewer" });
    await write();

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith("Letter not written", "The item you are disputing must be 1000 characters or fewer"),
    );
    expect(screen.getByLabelText("The item you are disputing")).toBeTruthy();
  });
});

// A letter costs credits: while one is on its way the button says so and
// takes no second tap (the store sends one request at a time), and the form
// holds what the letter is being written from.
describe("while a letter is being written", () => {
  beforeEach(() => {
    mockGenerating = true;
  });

  it("takes no second tap, and holds the form", async () => {
    render(<UseStrategyScreen />);
    const details = await screen.findByLabelText("The item you are disputing");

    fireEvent.changeText(details, "A late payment");
    fireEvent.press(screen.getByLabelText("Experian"));
    fireEvent.changeText(screen.getByLabelText(ACCOUNT_LAST4), "1234");
    const busy = screen.getByRole("button", { name: "Writing…" });
    fireEvent.press(busy);

    expect(busy.props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByLabelText("The item you are disputing").props.value).toBe("");
    expect(screen.getByLabelText("Experian").props.accessibilityState).toEqual({ checked: false, disabled: true });
    expect(screen.getByLabelText(ACCOUNT_LAST4).props.value).toBe("");
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it("asks before leaving, and leaves only when told to", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    render(<UseStrategyScreen />);
    await screen.findByLabelText("The item you are disputing");
    const preventDefault = jest.fn();
    const goBack = { type: "GO_BACK" };

    expect(mockScreenOptions.at(-1)).toEqual({ gestureEnabled: false });
    expect(mockListeners).toHaveLength(1);
    act(() => mockListeners[0]({ preventDefault, data: { action: goBack } }));

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      "Your letter is still being written",
      "If you leave now, the letter still uses your credits and you won't see it.",
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === "Stay")?.onPress?.();
    expect(mockDispatch).not.toHaveBeenCalled();
    buttons.find((b) => b.text === "Leave")?.onPress?.();
    expect(mockDispatch).toHaveBeenCalledWith(goBack);
  });
});

it("lets the user leave freely while no letter is being written", async () => {
  render(<UseStrategyScreen />);
  await screen.findByLabelText("The item you are disputing");

  expect(mockListeners).toHaveLength(0);
  expect(mockScreenOptions.at(-1)).toEqual({ gestureEnabled: true });
});

it("starts clean when another strategy is opened on the screen", async () => {
  const { rerender } = render(<UseStrategyScreen />);
  fireEvent.changeText(await screen.findByLabelText("The item you are disputing"), "A late payment");
  fireEvent.press(screen.getByLabelText("Experian"));
  fireEvent.press(writeButton());
  await screen.findByText(LETTER);

  mockStrategyId = "debt_validation";
  mockGetStrategy.mockResolvedValue(strategyAnswer(COMPANY_STRATEGY));
  rerender(<UseStrategyScreen />);

  expect(await screen.findByLabelText("The collection agency's mailing address")).toBeTruthy();
  expect(screen.queryByText(LETTER)).toBeNull();
  expect(mockGetStrategy).toHaveBeenLastCalledWith("debt_validation");
});

describe("loading", () => {
  it("says the strategy did not load, keeps its title, and tries again", async () => {
    mockStrategyName = "Multi-Level Escalation";
    mockGetStrategy.mockResolvedValueOnce({ success: false, error: { code: "HTTP_500", message: "x" } });
    render(<UseStrategyScreen />);

    expect(await screen.findByText("We could not load this strategy.")).toBeTruthy();
    expect(screen.getByText("Multi-Level Escalation")).toBeTruthy();
    fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByLabelText("The item you are disputing")).toBeTruthy();
    expect(mockGetStrategy).toHaveBeenCalledTimes(2);
  });

  it("treats a request that throws as a strategy that did not load", async () => {
    mockGetStrategy.mockRejectedValueOnce(new Error("offline"));
    render(<UseStrategyScreen />);

    expect(await screen.findByText("We could not load this strategy.")).toBeTruthy();
  });
});

describe("the written letter", () => {
  async function writeLetter() {
    render(<UseStrategyScreen />);
    await screen.findByLabelText("The item you are disputing");
    fireEvent.changeText(screen.getByLabelText("The item you are disputing"), "A late payment");
    fireEvent.press(screen.getByLabelText("Experian"));
    fireEvent.press(writeButton());
    await screen.findByText(LETTER);
  }

  it("says nothing was sent or filed, and lists what the strategy does next", async () => {
    await writeLetter();

    expect(screen.getByText(/Fynvita has not sent this letter or filed a dispute/)).toBeTruthy();
    expect(screen.getByText("What the strategy does next")).toBeTruthy();
    expect(screen.getByText("Escalate to the CFPB")).toBeTruthy();
  });

  it("shares and copies the letter written", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
    await writeLetter();

    fireEvent.press(screen.getByText("Share Letter"));
    fireEvent.press(screen.getByText("Copy Letter"));

    await waitFor(() => expect(share).toHaveBeenCalledWith({ message: LETTER }));
    expect(mockSetString).toHaveBeenCalledWith(LETTER);
  });

  it("goes back with Done", async () => {
    await writeLetter();

    fireEvent.press(screen.getByText("Done"));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("returns to the form, as filled, from the letter", async () => {
    await writeLetter();

    fireEvent.press(screen.getByLabelText("Back"));

    expect(screen.getByLabelText("The item you are disputing").props.value).toBe("A late payment");
    expect(screen.queryByText(LETTER)).toBeNull();
  });
});
