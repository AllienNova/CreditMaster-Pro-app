/**
 * dispute/use-template: a template letter (ADR-0020).
 *
 * The screen asked for the user's name and address itself, built a letter on
 * the device whenever the server did not answer (with its own copy of the
 * bureaus' addresses) and showed it as the server's, said a dispute was saved
 * when the save had failed, titled one "Unknown" when it had no creditor, said
 * "Copied!" without copying, and its Send said the dispute had been submitted
 * to the bureau. It now renders the template's declared inputs, shows only the
 * server's letter, and saves a draft titled with the input that names the item.
 */
import React from "react";
import { Alert, Share } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import UseTemplateScreen from "../../../app/dispute/use-template";

// What Copy puts on the clipboard (the global mock's function is not a spy).
const mockSetString = jest.fn();
jest.mock("expo-clipboard", () => ({
  setStringAsync: (...args: unknown[]) => mockSetString(...args),
}));

const mockGetTemplate = jest.fn();
jest.mock("../../services/api/disputes", () => ({
  disputeResourcesApi: {
    getTemplate: (...a: unknown[]) => mockGetTemplate(...a),
  },
}));

const mockGenerate = jest.fn();
const mockCreate = jest.fn();
let mockGenerating = false;
jest.mock("../../store/disputeStore", () => ({
  useDisputeStore: () => ({
    generateTemplateLetter: mockGenerate,
    isGeneratingLetter: mockGenerating,
    createDispute: mockCreate,
  }),
}));

let mockTemplateId = "obsolete_debt";
let mockTemplateName = "Template";
const mockBack = jest.fn();
const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockNavigate, back: mockBack }),
  useLocalSearchParams: () => ({ templateId: mockTemplateId, templateName: mockTemplateName }),
}));

/** What DisputeTemplateDTO carries for a template that names the account. */
const OBSOLETE_DEBT = {
  id: "obsolete_debt",
  name: "Obsolete Debt Removal",
  category: { id: "time_barred", name: "Time-Barred & Obsolete Debts" },
  scenario: "A debt older than seven years still on the report",
  description: "Longer description",
  tone: "legal",
  fcraSection: ["§605(a)"],
  additionalLaws: [],
  requiredDocuments: ["Credit report showing the account"],
  bestPractices: ["Send by certified mail"],
  whenToUse: [],
  whenNotToUse: [],
  letter: {
    inputs: [
      { key: "CREDITOR_NAME", label: "The creditor's name, as your report shows it", maxLength: 120, required: true },
      { key: "SSN_LAST_4", label: "The last four digits of your Social Security number", maxLength: 4, required: false },
    ],
    referencesAccount: true,
    itemInput: "CREDITOR_NAME",
  },
};

/** And one that does not. */
const MIXED_FILE = {
  ...OBSOLETE_DEBT,
  id: "mixed_credit_file",
  letter: {
    inputs: [
      { key: "MIXED_ACCOUNTS_LIST", label: "The accounts on your report that are not yours", maxLength: 2000, required: true },
    ],
    referencesAccount: false,
    itemInput: "MIXED_ACCOUNTS_LIST",
  },
};

const LETTER = "Jane Doe\n1 Main St\n\nEquifax Information Services LLC\n\nI dispute the account.";
const CREDITOR = "The creditor's name, as your report shows it";
const SSN_LAST4 = "The last four digits of your Social Security number, optional";
const ACCOUNT_LAST4 = "The last four digits of the account number, optional";

function button(name: string) {
  return screen.getByRole("button", { name });
}

function isDisabled(name: string): boolean {
  return button(name).props.accessibilityState?.disabled === true;
}

async function fillAndWrite() {
  render(<UseTemplateScreen />);
  fireEvent.changeText(await screen.findByLabelText(CREDITOR), "  Capital One ");
  fireEvent.press(screen.getByLabelText("Equifax"));
  fireEvent.press(button("Write Letter"));
  await screen.findByText(LETTER);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockTemplateId = "obsolete_debt";
  mockTemplateName = "Template";
  mockGenerating = false;
  mockGetTemplate.mockResolvedValue({ success: true, data: { template: OBSOLETE_DEBT } });
  mockGenerate.mockResolvedValue({ written: true, letter: LETTER });
  mockCreate.mockResolvedValue({ id: "dispute-9" });
});

describe("the form", () => {
  it("asks for the template's own inputs, the bureau and the account's last four digits", async () => {
    render(<UseTemplateScreen />);

    expect(await screen.findByLabelText(CREDITOR)).toBeTruthy();
    // Optional inputs say so to a screen reader, as they do on screen.
    expect(screen.getByLabelText(SSN_LAST4)).toBeTruthy();
    expect(screen.getByLabelText("Which bureau is it to?").props.accessibilityRole).toBe("radiogroup");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByLabelText(ACCOUNT_LAST4)).toBeTruthy();
    expect(screen.getByText("• Credit report showing the account")).toBeTruthy();
    expect(screen.getByText("• Send by certified mail")).toBeTruthy();
    expect(screen.getByText(/Writing it uses no credits/)).toBeTruthy();
    expect(mockGetTemplate).toHaveBeenCalledWith("obsolete_debt");
  });

  it("shows no success rate for the template (G-010)", async () => {
    render(<UseTemplateScreen />);
    await screen.findByLabelText(CREDITOR);
    expect(screen.queryAllByText(/%\s*success/i)).toHaveLength(0);
  });

  it("asks for no name or address: the server signs the letter from the profile", async () => {
    render(<UseTemplateScreen />);
    await screen.findByLabelText(CREDITOR);

    expect(screen.queryByLabelText(/full name/i)).toBeNull();
    expect(screen.queryByLabelText(/address/i)).toBeNull();
  });

  it("writes only once every required input and the bureau are given", async () => {
    render(<UseTemplateScreen />);
    await screen.findByLabelText(CREDITOR);

    expect(isDisabled("Write Letter")).toBe(true);
    fireEvent.changeText(screen.getByLabelText(CREDITOR), "Capital One");
    expect(isDisabled("Write Letter")).toBe(true);
    fireEvent.press(screen.getByLabelText("TransUnion"));
    expect(isDisabled("Write Letter")).toBe(false);
    fireEvent.changeText(screen.getByLabelText(ACCOUNT_LAST4), "12");

    expect(isDisabled("Write Letter")).toBe(true);
  });

  it("sends the inputs given, trimmed, optional ones included, the bureau and the account's last four digits", async () => {
    render(<UseTemplateScreen />);
    fireEvent.changeText(await screen.findByLabelText(CREDITOR), "  Capital One ");
    fireEvent.changeText(screen.getByLabelText(SSN_LAST4), " 0042 ");
    fireEvent.press(screen.getByLabelText("Equifax"));
    fireEvent.changeText(screen.getByLabelText(ACCOUNT_LAST4), "4321");
    fireEvent.press(button("Write Letter"));

    expect(await screen.findByText(LETTER)).toBeTruthy();
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(mockGenerate).toHaveBeenCalledWith({
      templateId: "obsolete_debt",
      variables: { CREDITOR_NAME: "Capital One", SSN_LAST_4: "0042" },
      bureau: "equifax",
      accountNumber: "4321",
    });
  });

  it("asks for no account digits for a template that does not name the account, and sends none", async () => {
    mockTemplateId = "mixed_credit_file";
    mockGetTemplate.mockResolvedValue({ success: true, data: { template: MIXED_FILE } });
    render(<UseTemplateScreen />);
    fireEvent.changeText(await screen.findByLabelText("The accounts on your report that are not yours"), "Acme Bank");
    fireEvent.press(screen.getByLabelText("Experian"));

    expect(screen.queryByLabelText(ACCOUNT_LAST4)).toBeNull();
    fireEvent.press(button("Write Letter"));
    await waitFor(() => expect(mockGenerate).toHaveBeenCalled());
    expect(mockGenerate.mock.calls[0][0]).not.toHaveProperty("accountNumber");
  });
});

describe("a letter not written", () => {
  it("offers the profile when the profile cannot sign it", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockGenerate.mockResolvedValue({ written: false, reason: "profile_incomplete", message: "Add your address." });
    render(<UseTemplateScreen />);
    fireEvent.changeText(await screen.findByLabelText(CREDITOR), "Capital One");
    fireEvent.press(screen.getByLabelText("Equifax"));
    fireEvent.press(button("Write Letter"));

    await waitFor(() => expect(alert).toHaveBeenCalledWith("Add your name and address", "Add your address.", expect.any(Array)));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === "Open Profile")?.onPress?.();
    expect(mockNavigate).toHaveBeenCalledWith("/settings/profile");
  });

  it("shows no letter of its own: it passes on the route's words and keeps the form", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockGenerate.mockResolvedValue({ written: false, reason: "failed", message: "CREDITOR_NAME is required" });
    render(<UseTemplateScreen />);
    fireEvent.changeText(await screen.findByLabelText(CREDITOR), "Capital One");
    fireEvent.press(screen.getByLabelText("Equifax"));
    fireEvent.press(button("Write Letter"));

    await waitFor(() => expect(alert).toHaveBeenCalledWith("Letter not written", "CREDITOR_NAME is required"));
    expect(screen.queryByText("Your Letter")).toBeNull();
    expect(screen.getByLabelText(CREDITOR)).toBeTruthy();
  });
});

describe("the written letter", () => {
  it("shows the server's letter and its bureau, and says nothing was sent", async () => {
    await fillAndWrite();

    expect(screen.getByText("To Equifax")).toBeTruthy();
    expect(screen.getByText(/Fynvita has not sent this letter or filed a dispute/)).toBeTruthy();
    expect(screen.queryByText(/Sending to/)).toBeNull();
    expect(screen.queryByText(/Send Now/)).toBeNull();
  });

  it("saves a draft titled with the input that names the item, filed with the letter", async () => {
    await fillAndWrite();

    fireEvent.press(button("Save to My Disputes"));

    expect(await screen.findByText("Saved to your disputes")).toBeTruthy();
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith({
      bureau: "equifax",
      status: "draft",
      itemType: "time_barred",
      creditorName: "Capital One",
      disputeReason: "A debt older than seven years still on the report",
      letterContent: LETTER,
    });
    expect(screen.getByText(/Fynvita does not mail letters/)).toBeTruthy();
    expect(screen.queryByText(/submitted/i)).toBeNull();
  });

  it("opens the saved dispute, or finishes", async () => {
    await fillAndWrite();
    fireEvent.press(button("Save to My Disputes"));
    await screen.findByText("Saved to your disputes");

    fireEvent.press(screen.getByText("View Dispute"));
    fireEvent.press(screen.getByText("Done"));

    expect(mockNavigate).toHaveBeenCalledWith("/dispute/dispute-9");
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("says the save failed, keeps the letter, and saves it when tried again", async () => {
    mockCreate.mockResolvedValueOnce(null);
    await fillAndWrite();

    fireEvent.press(button("Save to My Disputes"));

    expect(await screen.findByText(/We couldn't save your dispute/)).toBeTruthy();
    expect(screen.queryByText("Saved to your disputes")).toBeNull();
    expect(screen.getByText(LETTER)).toBeTruthy();
    expect(isDisabled("Save to My Disputes")).toBe(false);
    fireEvent.press(button("Save to My Disputes"));

    expect(await screen.findByText("Saved to your disputes")).toBeTruthy();
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  // The press handler is reconfigured after the render that disables Save
  // (usePressability's effect), so two quick taps can both reach it.
  it("saves one draft however quickly Save is pressed twice", async () => {
    let finish!: (dispute: { id: string }) => void;
    mockCreate.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await fillAndWrite();

    act(() => {
      fireEvent.press(button("Save to My Disputes"));
      fireEvent.press(button("Save to My Disputes"));
    });
    await act(async () => finish({ id: "dispute-9" }));

    expect(await screen.findByText("Saved to your disputes")).toBeTruthy();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("keeps the letter on screen until its save is done", async () => {
    let finish!: (dispute: { id: string }) => void;
    mockCreate.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await fillAndWrite();
    fireEvent.press(button("Save to My Disputes"));

    expect(screen.getByLabelText("Back").props.accessibilityState).toEqual({ disabled: true });
    fireEvent.press(screen.getByLabelText("Back"));
    expect(screen.getByText(LETTER)).toBeTruthy();
    await act(async () => finish({ id: "dispute-9" }));

    expect(await screen.findByText("Saved to your disputes")).toBeTruthy();
  });

  it("drops the letter on going back, so a changed form is written again", async () => {
    const DISCOVER_LETTER = "Jane Doe\n1 Main St\n\nI dispute the Discover account.";
    await fillAndWrite();

    fireEvent.press(screen.getByLabelText("Back"));
    expect(screen.queryByText(LETTER)).toBeNull();
    mockGenerate.mockResolvedValueOnce({ written: true, letter: DISCOVER_LETTER });
    fireEvent.changeText(screen.getByLabelText(CREDITOR), "Discover");
    fireEvent.press(button("Write Letter"));

    expect(await screen.findByText(DISCOVER_LETTER)).toBeTruthy();
    expect(mockGenerate).toHaveBeenLastCalledWith(
      expect.objectContaining({ variables: { CREDITOR_NAME: "Discover" } }),
    );
    fireEvent.press(button("Save to My Disputes"));
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ creditorName: "Discover", letterContent: DISCOVER_LETTER }),
      ),
    );
  });

  it("shares and copies the letter written", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
    await fillAndWrite();

    fireEvent.press(screen.getByText("Share Letter"));
    fireEvent.press(screen.getByText("Copy Letter"));

    await waitFor(() => expect(share).toHaveBeenCalledWith({ message: LETTER }));
    expect(mockSetString).toHaveBeenCalledWith(LETTER);
  });
});

// While a letter is on its way the button takes no second tap (the store sends
// one request at a time) and the form holds what the letter is written from.
it("takes no second tap while a letter is being written, and holds the form", async () => {
  mockGenerating = true;
  render(<UseTemplateScreen />);

  fireEvent.changeText(await screen.findByLabelText(CREDITOR), "Capital One");
  fireEvent.press(screen.getByLabelText("Equifax"));
  fireEvent.changeText(screen.getByLabelText(ACCOUNT_LAST4), "1234");
  const busy = screen.getByRole("button", { name: "Writing…" });
  fireEvent.press(busy);

  expect(busy.props.accessibilityState).toEqual({ disabled: true, busy: true });
  expect(screen.getByLabelText(CREDITOR).props.value).toBe("");
  expect(screen.getByLabelText("Equifax").props.accessibilityState).toEqual({ checked: false, disabled: true });
  expect(screen.getByLabelText(ACCOUNT_LAST4).props.value).toBe("");
  expect(mockGenerate).not.toHaveBeenCalled();
});

it("starts clean when another template is opened on the screen", async () => {
  const { rerender } = render(<UseTemplateScreen />);
  fireEvent.changeText(await screen.findByLabelText(CREDITOR), "Capital One");
  fireEvent.press(screen.getByLabelText("Equifax"));
  fireEvent.press(button("Write Letter"));
  await screen.findByText(LETTER);

  mockTemplateId = "mixed_credit_file";
  mockGetTemplate.mockResolvedValue({ success: true, data: { template: MIXED_FILE } });
  rerender(<UseTemplateScreen />);

  expect(await screen.findByLabelText("The accounts on your report that are not yours")).toBeTruthy();
  expect(screen.queryByText(LETTER)).toBeNull();
  expect(screen.getByLabelText("Equifax").props.accessibilityState).toEqual({ checked: false, disabled: false });
});

describe("loading", () => {
  it("says the template did not load, keeps its title, and tries again", async () => {
    mockTemplateName = "Obsolete Debt Removal";
    mockGetTemplate.mockResolvedValueOnce({ success: false, error: { code: "HTTP_404", message: "x" } });
    render(<UseTemplateScreen />);

    expect(await screen.findByText("We could not load this template.")).toBeTruthy();
    expect(screen.getByText("Obsolete Debt Removal")).toBeTruthy();
    fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByLabelText(CREDITOR)).toBeTruthy();
    expect(mockGetTemplate).toHaveBeenCalledTimes(2);
  });

  it("treats a request that throws as a template that did not load", async () => {
    mockGetTemplate.mockRejectedValueOnce(new Error("offline"));
    render(<UseTemplateScreen />);

    expect(await screen.findByText("We could not load this template.")).toBeTruthy();
  });
});
