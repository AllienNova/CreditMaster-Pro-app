/**
 * New Dispute Screen — real disputable-items wiring (M2-2).
 *
 * The wizard's step 3 ("Select Items to Dispute") used to render a hardcoded
 * MOCK_CREDIT_ITEMS array (Capital One Platinum, ABC Collections, Chase Freedom,
 * Discover It, Bank of America). It now fetches the user's real disputable items
 * from creditRepairApi.getDisputableItems (GET /api/credit-repair/disputable-items)
 * on mount, with honest inline loading / error / empty states. These tests prove
 * the fetch happens on mount, real items render and are selectable, a null balance
 * renders "—" (never a fabricated $0), the removed mock strings never appear, each
 * honest state shows, and a selected real item flows through to the review step
 * that feeds the submit payload. The API boundary and the dispute store are mocked
 * — no live route is hit.
 *
 * Until 2026-10-24 "Use AI to improve" never wrote a letter (it asked routes
 * that do not exist), and its answer would have replaced the reason the user
 * gave. The letter is now written from the dispute and its reason, signed from
 * the profile (ADR-0019), and kept apart from the reason.
 *
 * Until 2026-10-23 "Submit Dispute" only advanced to a "Dispute Submitted" screen
 * ("You will be notified when there are updates") and never called the store:
 * no dispute was ever saved. Saving now happens, says "saved as a draft" because
 * that is what POST /api/disputes creates, and claims nothing was sent. Step 3
 * also offered every item whatever the bureau; it now offers only the items on
 * the chosen bureau's report, since another bureau answers "not on our file".
 */

import React from "react";
import { Alert } from "react-native";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import type { DisputableItem } from "../../services/api/creditRepair";

const mockGetDisputableItems = jest.fn();
const mockCreateDispute = jest.fn();
const mockGenerateAILetter = jest.fn();
let mockIsGenerating = false;

jest.mock("../../services/api/creditRepair", () => ({
  creditRepairApi: {
    getDisputableItems: (...args: unknown[]) => mockGetDisputableItems(...args),
  },
}));

jest.mock("../../store/disputeStore", () => ({
  useDisputeStore: () => ({
    generateAILetter: mockGenerateAILetter,
    isGeneratingLetter: mockIsGenerating,
    createDispute: mockCreateDispute,
    isCreating: false,
  }),
}));

// The global expo-router mock (jest.setup.js) hands out a new push on every
// call, which a test cannot read; this one keeps it.
const mockPush = jest.fn();
let mockLeaveListeners: unknown[] = [];
let mockGestureEnabled: boolean | undefined;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useNavigation: () => ({
    addListener: (_event: string, listener: unknown) => {
      mockLeaveListeners = [...mockLeaveListeners, listener];
      return () => {
        mockLeaveListeners = mockLeaveListeners.filter((l) => l !== listener);
      };
    },
    dispatch: () => undefined,
  }),
  Stack: {
    Screen: ({ options }: { options: { gestureEnabled?: boolean } }) => {
      mockGestureEnabled = options.gestureEnabled;
      return null;
    },
  },
}));

import CreateDisputeScreen from "../../../app/dispute/create";

function item(over: Partial<DisputableItem> = {}): DisputableItem {
  return {
    id: "i1",
    accountName: "Chase Sapphire",
    status: "Late 30 days",
    balance: 890,
    type: "account",
    bureau: "experian",
    ...over,
  };
}

// Drive the wizard from step 1 to step 3 (the items list): pick a bureau, then a
// dispute type, pressing "Next" between each. Navigation does not depend on the
// items fetch, so this works whether the fetch is pending, resolved, or failed.
function goToItemsStep() {
  fireEvent.press(screen.getByText("Experian"));
  fireEvent.press(screen.getByText("Next"));
  fireEvent.press(screen.getByText("Late Payment"));
  fireEvent.press(screen.getByText("Next"));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockIsGenerating = false;
  mockLeaveListeners = [];
  mockGestureEnabled = undefined;
});

describe("New Dispute Screen — item list wiring", () => {
  it("fetches disputable items from the API on mount", async () => {
    mockGetDisputableItems.mockResolvedValue({
      success: true,
      data: { items: [] },
    });
    render(<CreateDisputeScreen />);
    await waitFor(() =>
      expect(mockGetDisputableItems).toHaveBeenCalledTimes(1),
    );
  });

  it("renders real items on step 3, keeps a null balance honest, and never the removed mock items", async () => {
    mockGetDisputableItems.mockResolvedValue({
      success: true,
      data: {
        items: [
          item({ id: "i1", accountName: "Chase Sapphire", status: "Late 30 days", balance: 890, type: "account" }),
          item({ id: "i2", accountName: "XYZ Lender", status: "Unauthorized inquiry", balance: null, type: "inquiry" }),
        ],
      },
    });

    render(<CreateDisputeScreen />);
    goToItemsStep();

    // Real item names from the API.
    expect(await screen.findByText("Chase Sapphire")).toBeTruthy();
    expect(screen.getByText("XYZ Lender")).toBeTruthy();

    // A real balance renders; a null balance (the inquiry) renders "—", never $0.
    expect(screen.getByText("$890")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByText("$0")).toBeNull();

    // The five former hardcoded MOCK_CREDIT_ITEMS names must never appear.
    expect(screen.queryByText("Capital One Platinum")).toBeNull();
    expect(screen.queryByText("ABC Collections")).toBeNull();
    expect(screen.queryByText("Chase Freedom")).toBeNull();
    expect(screen.queryByText("Discover It")).toBeNull();
    expect(screen.queryByText("Bank of America")).toBeNull();
  });

  it("lets the user select a fetched item", async () => {
    mockGetDisputableItems.mockResolvedValue({
      success: true,
      data: {
        items: [
          item({ id: "i1", accountName: "Chase Sapphire" }),
          item({ id: "i2", accountName: "XYZ Lender", balance: null, type: "inquiry" }),
        ],
      },
    });

    render(<CreateDisputeScreen />);
    goToItemsStep();

    // Nothing selected initially.
    expect(await screen.findByText("0 of 2 selected")).toBeTruthy();

    // Selecting a real item updates the count — proving the fetched list is
    // interactive, not static.
    fireEvent.press(screen.getByText("Chase Sapphire"));
    expect(screen.getByText("1 of 2 selected")).toBeTruthy();
  });

  it("shows the loading state on step 3 while the first fetch is in flight", () => {
    mockGetDisputableItems.mockReturnValue(new Promise<never>(() => undefined));
    render(<CreateDisputeScreen />);
    goToItemsStep();
    expect(screen.getByTestId("dispute-items-loading")).toBeTruthy();
  });

  it("shows an honest error state with retry when the fetch fails", async () => {
    mockGetDisputableItems.mockResolvedValue({
      success: false,
      error: { code: "NETWORK_ERROR", message: "Network down" },
    });

    render(<CreateDisputeScreen />);
    goToItemsStep();

    expect(await screen.findByTestId("dispute-items-error")).toBeTruthy();
    expect(screen.getByText("Network down")).toBeTruthy();

    // Retry re-fetches.
    mockGetDisputableItems.mockResolvedValue({
      success: true,
      data: { items: [] },
    });
    fireEvent.press(screen.getByText("Try Again"));
    await waitFor(() =>
      expect(mockGetDisputableItems).toHaveBeenCalledTimes(2),
    );
  });

  it("shows the inline empty state when the user has nothing to dispute", async () => {
    mockGetDisputableItems.mockResolvedValue({
      success: true,
      data: { items: [] },
    });

    render(<CreateDisputeScreen />);
    goToItemsStep();

    expect(await screen.findByTestId("dispute-items-empty")).toBeTruthy();
    expect(screen.getByText("Nothing to dispute right now")).toBeTruthy();
  });

  it("carries a selected real item into the review step that feeds the submit payload", async () => {
    mockGetDisputableItems.mockResolvedValue({
      success: true,
      data: {
        items: [
          item({ id: "i1", accountName: "Chase Sapphire", status: "Late 30 days" }),
        ],
      },
    });

    render(<CreateDisputeScreen />);
    goToItemsStep();

    // Select the real item on step 3, then advance through the message step to
    // the review step. The review renders each selected item as
    // "{accountName} - {status}" — the exact data handleSubmit sends to the
    // dispute store — so a real item here proves the selection -> submit path
    // carries real data, not the removed mock.
    fireEvent.press(await screen.findByText("Chase Sapphire"));
    fireEvent.press(screen.getByText("Next")); // step 3 -> 4 (message)
    fireEvent.press(screen.getByText("Next")); // step 4 -> 5 (review)

    expect(
      await screen.findByText("Chase Sapphire - Late 30 days"),
    ).toBeTruthy();
    // The review never surfaces a removed mock item.
    expect(screen.queryByText("Capital One Platinum - Late 30 days")).toBeNull();
  });
});

const CHASE = item({ id: "i1", accountName: "Chase Sapphire", bureau: "experian" });
const XYZ = item({ id: "i2", accountName: "XYZ Lender", bureau: "equifax", type: "inquiry", balance: null });
const LAKESIDE = item({ id: "i3", accountName: "Lakeside Lending", bureau: null, status: "Late 60 days" });

function serveItems(items: DisputableItem[]) {
  mockGetDisputableItems.mockResolvedValue({ success: true, data: { items } });
}

// From step 3 back to step 1, choose another bureau, and return to step 3.
function moveToBureau(name: string) {
  fireEvent.press(screen.getByText("Back"));
  fireEvent.press(screen.getByText("Back"));
  fireEvent.press(screen.getByText(name));
  fireEvent.press(screen.getByText("Next"));
  fireEvent.press(screen.getByText("Next"));
}

describe("New Dispute Screen — items follow the bureau", () => {
  it("offers only the items on the chosen bureau's report, and says how many are elsewhere", async () => {
    serveItems([CHASE, XYZ, LAKESIDE]);
    render(<CreateDisputeScreen />);
    goToItemsStep();

    expect(await screen.findByText("Chase Sapphire")).toBeTruthy();
    expect(screen.getByText("Lakeside Lending")).toBeTruthy();
    expect(screen.queryByText("XYZ Lender")).toBeNull();
    expect(screen.getByText("Bureau not recorded")).toBeTruthy();
    expect(screen.getByText("0 of 2 selected")).toBeTruthy();
    expect(screen.getByText(/^1 item on another bureau.s report is not shown\./)).toBeTruthy();
  });

  it("counts several items on other bureaus' reports", async () => {
    serveItems([CHASE, XYZ, item({ id: "i4", accountName: "Everyday Bank", bureau: "transunion" })]);
    render(<CreateDisputeScreen />);
    goToItemsStep();

    expect(
      await screen.findByText(/^2 items on other bureaus. reports are not shown\./),
    ).toBeTruthy();
  });

  it("says when nothing on the chosen bureau's report is disputable", async () => {
    serveItems([XYZ]);
    render(<CreateDisputeScreen />);
    goToItemsStep();

    expect(await screen.findByText("Nothing on your Experian report to dispute")).toBeTruthy();
    expect(screen.getByText(/^1 item on another bureau.s report is not shown\./)).toBeTruthy();
    expect(screen.queryByText("Select All")).toBeNull();
  });

  it("selects all of the offered items and none of the others", async () => {
    serveItems([CHASE, XYZ, LAKESIDE]);
    render(<CreateDisputeScreen />);
    goToItemsStep();
    await screen.findByText("Chase Sapphire");

    fireEvent.press(screen.getByText("Select All"));
    expect(screen.getByText("2 of 2 selected")).toBeTruthy();

    moveToBureau("Equifax");

    // Lakeside (bureau not recorded) stays picked; XYZ Lender was never picked.
    expect(await screen.findByText("1 of 2 selected")).toBeTruthy();
    expect(screen.queryByText("Chase Sapphire")).toBeNull();
  });

  it("does not dispute an item with a bureau that does not report it", async () => {
    serveItems([CHASE, XYZ]);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    render(<CreateDisputeScreen />);
    goToItemsStep();
    fireEvent.press(await screen.findByText("Chase Sapphire"));

    moveToBureau("Equifax");
    fireEvent.press(screen.getByText("Next"));

    expect(alert).toHaveBeenCalledWith("Required", "Please select at least one item to dispute");
    expect(screen.getByText("Select Items to Dispute")).toBeTruthy();
  });
});

describe("New Dispute Screen — saving", () => {
  async function reachReview() {
    serveItems([CHASE]);
    render(<CreateDisputeScreen />);
    goToItemsStep();
    fireEvent.press(await screen.findByText("Chase Sapphire"));
    fireEvent.press(screen.getByText("Next")); // step 3 -> 4 (message)
    fireEvent.press(screen.getByText("Next")); // step 4 -> 5 (review)
    await screen.findByText("Review Your Dispute");
  }

  it("saves the dispute, and says it is a draft that has not been sent", async () => {
    mockCreateDispute.mockResolvedValue({ id: "d-1" });
    await reachReview();

    fireEvent.press(screen.getByText("Save Dispute"));

    expect(await screen.findByText("Dispute saved")).toBeTruthy();
    expect(mockCreateDispute).toHaveBeenCalledTimes(1);
    expect(mockCreateDispute).toHaveBeenCalledWith({
      bureau: "experian",
      status: "draft",
      itemType: "late_payment",
      creditorName: "Chase Sapphire",
      disputeReason: expect.stringContaining("disputing a late payment"),
      letterContent: expect.stringContaining("disputing a late payment"),
    });
    expect(screen.getByText(/Fynvita has not sent it to Experian\./)).toBeTruthy();
    expect(screen.queryByText(/submitted/i)).toBeNull();
    expect(screen.queryByText(/will be notified/i)).toBeNull();
  });

  // The press handler is reconfigured after the render that disables Save
  // (usePressability's effect), so two quick taps can both reach it.
  it("saves one dispute however quickly Save is pressed twice", async () => {
    let finish!: (dispute: { id: string }) => void;
    mockCreateDispute.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await reachReview();

    act(() => {
      fireEvent.press(screen.getByText("Save Dispute"));
      fireEvent.press(screen.getByText("Save Dispute"));
    });
    await act(async () => finish({ id: "d-1" }));

    expect(await screen.findByText("Dispute saved")).toBeTruthy();
    expect(mockCreateDispute).toHaveBeenCalledTimes(1);
  });

  it("stays on the review and says so when the dispute is not saved", async () => {
    mockCreateDispute.mockResolvedValue(null);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await reachReview();

    fireEvent.press(screen.getByText("Save Dispute"));

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith("Dispute not saved", expect.any(String)),
    );
    expect(screen.getByText("Review Your Dispute")).toBeTruthy();
    expect(screen.queryByText("Dispute saved")).toBeNull();
    expect(screen.getByText("Save Dispute")).toBeTruthy();
  });
});

describe("New Dispute Screen — writing the letter with AI", () => {
  const LETTER = "Ada Lovelace\n12 Analytical Row\n\nTHE SIGNED LETTER";
  const PROFILE_TEXT =
    "A dispute letter is signed with your full name and carries your address as its return address. Add your address in Settings → Profile.";
  type Shown = { title: string; message?: string; buttons?: { text?: string; onPress?: () => void }[] };
  let alerts: Shown[];

  beforeEach(() => {
    alerts = [];
    jest.spyOn(Alert, "alert").mockImplementation((title, message, buttons) => {
      alerts.push({ title, message, buttons: buttons as Shown["buttons"] });
    });
  });

  async function reachMessageStep(items: DisputableItem[] = [CHASE]) {
    serveItems(items);
    render(<CreateDisputeScreen />);
    goToItemsStep();
    fireEvent.press(await screen.findByText(items[0].accountName));
    fireEvent.press(screen.getByText("Next")); // step 3 -> 4 (message)
    await screen.findByText("Customize Your Message");
  }

  function reason(): string {
    return screen.getByLabelText("Why you are disputing").props.value;
  }

  it("asks for the letter from the dispute and its reason, and keeps the letter apart", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: true, letter: LETTER });
    mockCreateDispute.mockResolvedValue({ id: "d-1" });
    await reachMessageStep();
    const given = reason();

    fireEvent.press(screen.getByText("Use AI to improve"));

    await waitFor(() =>
      expect(screen.getByLabelText("Your letter, written with AI").props.value).toBe(LETTER),
    );
    expect(mockGenerateAILetter).toHaveBeenCalledWith({
      bureau: "experian",
      itemType: "Late Payment",
      itemDescription: "Chase Sapphire",
      reason: given,
    });
    expect(given).toContain("disputing a late payment");
    expect(reason()).toBe(given);
    expect(screen.getByText(/signed with the name in your profile, and the address there is its return address/)).toBeTruthy();

    fireEvent.press(screen.getByText("Next")); // step 4 -> 5 (review)
    expect(await screen.findByText(LETTER)).toBeTruthy();
    fireEvent.press(screen.getByText("Save Dispute"));

    await screen.findByText("Dispute saved");
    expect(mockCreateDispute).toHaveBeenCalledWith(
      expect.objectContaining({ disputeReason: given, letterContent: LETTER }),
    );
  });

  it("writes again from the reason, never from the letter it wrote", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: true, letter: LETTER });
    await reachMessageStep();
    const given = reason();

    fireEvent.press(screen.getByText("Use AI to improve"));
    await screen.findByLabelText("Your letter, written with AI");
    fireEvent.press(screen.getByText("Use AI to improve"));

    await waitFor(() => expect(mockGenerateAILetter).toHaveBeenCalledTimes(2));
    expect(mockGenerateAILetter.mock.calls[1][0].reason).toBe(given);
  });

  it("files the letter as the user edited it", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: true, letter: LETTER });
    mockCreateDispute.mockResolvedValue({ id: "d-1" });
    await reachMessageStep();
    fireEvent.press(screen.getByText("Use AI to improve"));
    fireEvent.changeText(await screen.findByLabelText("Your letter, written with AI"), `${LETTER}\nP.S.`);

    fireEvent.press(screen.getByText("Next"));
    fireEvent.press(await screen.findByText("Save Dispute"));

    await screen.findByText("Dispute saved");
    expect(mockCreateDispute).toHaveBeenCalledWith(
      expect.objectContaining({ letterContent: `${LETTER}\nP.S.` }),
    );
  });

  it("drops the letter when the dispute moves to another bureau", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: true, letter: LETTER });
    mockCreateDispute.mockResolvedValue({ id: "d-1" });
    await reachMessageStep([LAKESIDE]);
    const given = reason();
    fireEvent.press(screen.getByText("Use AI to improve"));
    await screen.findByLabelText("Your letter, written with AI");

    // Back to the bureau, which the letter is addressed to.
    fireEvent.press(screen.getByText("Back"));
    moveToBureau("Equifax");
    fireEvent.press(screen.getByText("Next")); // step 3 -> 4

    await screen.findByText("Customize Your Message");
    expect(screen.queryByLabelText("Your letter, written with AI")).toBeNull();
    fireEvent.press(screen.getByText("Next"));
    fireEvent.press(await screen.findByText("Save Dispute"));
    await screen.findByText("Dispute saved");
    expect(mockCreateDispute).toHaveBeenCalledWith(
      expect.objectContaining({ bureau: "equifax", letterContent: given }),
    );
  });

  it("saves the user's reason as the letter when they empty the one AI wrote", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: true, letter: LETTER });
    mockCreateDispute.mockResolvedValue({ id: "d-1" });
    await reachMessageStep();
    const given = reason();
    fireEvent.press(screen.getByText("Use AI to improve"));
    fireEvent.changeText(await screen.findByLabelText("Your letter, written with AI"), "  \n");

    fireEvent.press(screen.getByText("Next"));
    await screen.findByText("Review Your Dispute");
    expect(screen.queryByText("Letter, written with AI")).toBeNull();
    fireEvent.press(screen.getByText("Save Dispute"));

    await screen.findByText("Dispute saved");
    expect(mockCreateDispute).toHaveBeenCalledWith(
      expect.objectContaining({ disputeReason: given, letterContent: given }),
    );
  });

  it("says nothing when asked again while a letter is being written", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: false, reason: "in_progress" });
    await reachMessageStep();

    fireEvent.press(screen.getByText("Use AI to improve"));

    await waitFor(() => expect(mockGenerateAILetter).toHaveBeenCalledTimes(1));
    expect(alerts).toEqual([]);
  });

  // Ids are never joined into one string, where ["a|b", "c"] and ["a", "b|c"] read the same.
  it("keeps a letter for its own items only, whatever their ids hold", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: true, letter: LETTER });
    const items = [
      item({ id: "a|b", accountName: "First Bank" }),
      item({ id: "c", accountName: "Second Bank" }),
      item({ id: "a", accountName: "Third Bank" }),
      item({ id: "b|c", accountName: "Fourth Bank" }),
    ];
    await reachMessageStep(items);
    fireEvent.press(screen.getByText("Back")); // step 4 -> 3 (items)
    fireEvent.press(await screen.findByText("Second Bank"));
    fireEvent.press(screen.getByText("Next"));
    fireEvent.press(await screen.findByText("Use AI to improve"));
    await screen.findByLabelText("Your letter, written with AI");

    fireEvent.press(screen.getByText("Back"));
    for (const name of ["First Bank", "Second Bank", "Third Bank", "Fourth Bank"]) {
      fireEvent.press(await screen.findByText(name));
    }
    fireEvent.press(screen.getByText("Next"));

    await screen.findByText("Customize Your Message");
    expect(screen.queryByLabelText("Your letter, written with AI")).toBeNull();
  });

  it("offers the profile when it cannot sign the letter", async () => {
    mockGenerateAILetter.mockResolvedValue({
      written: false,
      reason: "profile_incomplete",
      message: PROFILE_TEXT,
    });
    await reachMessageStep();

    fireEvent.press(screen.getByText("Use AI to improve"));

    await waitFor(() => expect(alerts).toHaveLength(1));
    expect(alerts[0].title).toBe("Add your name and address");
    expect(alerts[0].message).toBe(PROFILE_TEXT);
    expect(alerts[0].buttons?.map((b) => b.text)).toEqual(["Not now", "Open Profile"]);
    alerts[0].buttons?.[1].onPress?.();
    expect(mockPush).toHaveBeenCalledWith("/settings/profile");
    expect(screen.queryByLabelText("Your letter, written with AI")).toBeNull();
  });

  it("says why the letter was not written", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: false, reason: "failed", message: "Insufficient credits" });
    await reachMessageStep();

    fireEvent.press(screen.getByText("Use AI to improve"));

    await waitFor(() =>
      expect(alerts).toEqual([{ title: "Letter not written", message: "Insufficient credits", buttons: undefined }]),
    );
  });

  it("says the letter is being written, and takes no second request meanwhile", async () => {
    mockIsGenerating = true;
    await reachMessageStep();

    const button = screen.getByRole("button", { name: /Generating/ });
    expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    fireEvent.press(button);

    expect(mockGenerateAILetter).not.toHaveBeenCalled();
    expect(screen.queryByText("Use AI to improve")).toBeNull();
  });

  // The letter is paid for when written, seen or not (LetterForm's
  // ConfirmLeaveWhileWriting holds the confirmation itself).
  it("asks before the screen is left while the letter is being written", async () => {
    mockIsGenerating = true;
    await reachMessageStep();

    expect(mockLeaveListeners).toHaveLength(1);
    expect(mockGestureEnabled).toBe(false);
  });

  it("lets the screen be left freely while no letter is being written", async () => {
    await reachMessageStep();

    expect(mockLeaveListeners).toHaveLength(0);
    expect(mockGestureEnabled).toBe(true);
  });

  it("opens the letter again from the review", async () => {
    mockGenerateAILetter.mockResolvedValue({ written: true, letter: LETTER });
    await reachMessageStep();
    fireEvent.press(screen.getByText("Use AI to improve"));
    await screen.findByLabelText("Your letter, written with AI");
    fireEvent.press(screen.getByText("Next")); // step 4 -> 5 (review)
    await screen.findByText("Letter, written with AI");

    // The review's last Edit is the letter's.
    const edits = screen.getAllByText("Edit");
    fireEvent.press(edits[edits.length - 1]);

    expect(await screen.findByLabelText("Your letter, written with AI")).toBeTruthy();
  });

  it("asks for a reason before asking the AI", async () => {
    await reachMessageStep();
    fireEvent.changeText(screen.getByLabelText("Why you are disputing"), "   ");

    fireEvent.press(screen.getByText("Use AI to improve"));

    expect(alerts).toEqual([
      { title: "Required", message: "Write why you are disputing this, then try again.", buttons: undefined },
    ]);
    expect(mockGenerateAILetter).not.toHaveBeenCalled();
  });
});

it("reopens the matching step from each Edit on the review", async () => {
  mockGetDisputableItems.mockResolvedValue({
    success: true,
    data: { items: [item()] },
  });
  render(<CreateDisputeScreen />);
  goToItemsStep();
  fireEvent.press(await screen.findByText("Chase Sapphire"));
  fireEvent.press(screen.getByText("Next"));
  fireEvent.press(screen.getByText("Next"));
  const edits = ["Edit bureau", "Edit dispute type", "Edit items", "Edit message"];
  edits.forEach((label, index) => {
    fireEvent.press(screen.getByLabelText(label));
    expect(screen.queryByLabelText(label)).toBeNull();
    for (let step = index + 1; step < 5; step += 1) {
      fireEvent.press(screen.getByText("Next"));
    }
    expect(screen.getByLabelText(label)).toBeTruthy();
  });
});
