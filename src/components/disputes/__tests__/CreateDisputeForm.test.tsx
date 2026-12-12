/**
 * The dispute form: the items it offers from the user's own report, and what
 * it files. The routes are the only thing stood in for, at the network (MSW),
 * and each stand-in answers as the real route does.
 *
 * Until 2026-10-23 the form read `data.dispute.id` from POST /api/disputes,
 * which answers `{ success, data: dispute }`: the dispute was filed, the read
 * threw, and the user saw an error for a dispute that existed. A draft was
 * saved with the invented letter "Draft - Letter not generated yet", and Save
 * Draft was offered before there was a reason, which the route (and the
 * `disputes.reason NOT NULL` column) refuses. The credit-report item picker the
 * old wizard had was gone.
 *
 * Until 2026-10-24 step 4 asked for a name and address and sent them to the
 * model with the dispute. The letter is now signed from the profile and the
 * model writes only its body (ADR-0019).
 */

import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import CreateDisputeForm from "../CreateDisputeForm";

const mockPushes: string[] = [];
let mockUserId: string | null = "user-1";
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: (url: string) => mockPushes.push(url) }),
}));
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: mockUserId ? { id: mockUserId, email: "user@example.com" } : null,
    loading: false,
  }),
}));

const ITEMS_URL = "http://localhost/api/credit-repair/disputable-items";
const DISPUTES_URL = "http://localhost/api/disputes";
const GENERATE_URL = "http://localhost/api/disputes/generate";

const CAPITAL_ONE = { id: "acc-1", accountName: "Capital One", status: "late_30", balance: 1200.55, type: "account", bureau: "experian", accountType: "credit_card" };
const ABC_COLLECTIONS = { id: "acc-2", accountName: "ABC Collections", status: "collection", balance: 450, type: "account", bureau: "experian", accountType: "other" };
const AUTO_INQUIRY = { id: "inq-1", accountName: "Auto Financing Inc", status: "hard", balance: null, type: "inquiry", bureau: "experian", accountType: null };
const EVERYDAY_BANK = { id: "acc-3", accountName: "Everyday Bank", status: "charge_off", balance: 3000, type: "account", bureau: "equifax", accountType: "credit_card" };
const LAKESIDE = { id: "acc-4", accountName: "Lakeside Lending", status: "late_60", balance: null, type: "account", bureau: null, accountType: "installment" };
const ITEMS = [CAPITAL_ONE, ABC_COLLECTIONS, AUTO_INQUIRY, EVERYDAY_BANK, LAKESIDE];

let filed: unknown[] = [];

function reportItems(status: number, body: Record<string, unknown>) {
  server.use(rest.get(ITEMS_URL, (_req, res, ctx) => res(ctx.status(status), ctx.json(body))));
}

function disputesAnswer(status: number, body: Record<string, unknown>) {
  server.use(
    rest.post(DISPUTES_URL, async (req, res, ctx) => {
      filed.push(await req.json());
      return res(ctx.status(status), ctx.json(body));
    }),
  );
}

function chooseBureau(name: RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
}

async function openItemStep() {
  render(<CreateDisputeForm />);
  chooseBureau(/Experian/);
  await screen.findByRole("heading", { name: "Item Information" });
}

async function giveReason(reason: string) {
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.change(await screen.findByPlaceholderText(/Provide a detailed explanation/), {
    target: { value: reason },
  });
}

function holdItems(): () => void {
  let release!: () => void;
  const answered = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    rest.get(ITEMS_URL, async (_req, res, ctx) => {
      await answered;
      return res(ctx.json({ items: [] }));
    }),
  );
  return release;
}

beforeEach(() => {
  mockPushes.length = 0;
  mockUserId = "user-1";
  filed = [];
  reportItems(200, { items: ITEMS });
  server.use(
    rest.post(GENERATE_URL, (_req, res, ctx) =>
      res(ctx.json({ success: true, data: { disputeLetter: "THE LETTER" } })),
    ),
  );
});

describe("the item picker", () => {
  it("offers the items on the chosen bureau's report, and says how many are elsewhere", async () => {
    await openItemStep();

    await screen.findByRole("group", { name: "Items on your Experian report" });
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    for (const name of [/^Capital One/, /^ABC Collections/, /^Auto Financing Inc/, /^Lakeside Lending/]) {
      expect(screen.getByRole("radio", { name })).toBeInTheDocument();
    }
    // Reported by Equifax: an Experian dispute about it is answered "not on our file".
    expect(screen.queryByText(/Everyday Bank/)).toBeNull();
    expect(screen.getByText(/^1 item on another bureau.s report is not shown\./)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Lakeside Lending.*Bureau not recorded/ })).toBeInTheDocument();
  });

  it.each([
    ["Capital One", "Credit Card", "Capital One, 30 days late, balance $1,200.55"],
    ["ABC Collections", "Collection Account", "ABC Collections, in collection, balance $450.00"],
    ["Auto Financing Inc", "Hard Inquiry", "Auto Financing Inc, hard inquiry"],
  ])("picking %s fills in what the report says it is", async (name, type, description) => {
    await openItemStep();

    fireEvent.click(await screen.findByRole("radio", { name: new RegExp(`^${name}`) }));

    expect(screen.getByRole("radio", { name: new RegExp(`^${name}`) })).toBeChecked();
    expect(screen.getByLabelText("Item Type")).toHaveValue(type);
    expect(screen.getByLabelText("Item Description")).toHaveValue(description);
  });

  it("leaves the item type to the user when the report does not say it", async () => {
    await openItemStep();
    fireEvent.change(screen.getByLabelText("Item Type"), { target: { value: "Personal Loan" } });

    fireEvent.click(await screen.findByRole("radio", { name: /^Lakeside Lending/ }));

    expect(screen.getByLabelText("Item Type")).toHaveValue("Personal Loan");
    expect(screen.getByLabelText("Item Description")).toHaveValue("Lakeside Lending, 60 days late");
  });

  it.each([
    [
      "an account whose type was not recorded",
      { ...EVERYDAY_BANK, bureau: "experian", accountType: null },
      "Everyday Bank, charged off, balance $3,000.00",
    ],
    [
      "a soft inquiry",
      { ...AUTO_INQUIRY, status: "soft" },
      "Auto Financing Inc, soft inquiry",
    ],
    [
      "a status spelled another way",
      { ...EVERYDAY_BANK, bureau: "experian", accountType: "installment", status: "Charge-Off" },
      "Everyday Bank, charge off, balance $3,000.00",
    ],
  ])("describes %s and keeps the user's item type", async (_label, item, description) => {
    reportItems(200, { items: [item] });
    await openItemStep();
    fireEvent.change(screen.getByLabelText("Item Type"), { target: { value: "Other" } });

    fireEvent.click(await screen.findByRole("radio"));

    expect(screen.getByLabelText("Item Type")).toHaveValue("Other");
    expect(screen.getByLabelText("Item Description")).toHaveValue(description);
  });

  it("drops a picked item when the dispute moves to a bureau that does not report it", async () => {
    await openItemStep();
    fireEvent.click(await screen.findByRole("radio", { name: /^Capital One/ }));

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    chooseBureau(/Equifax/);

    await screen.findByRole("group", { name: "Items on your Equifax report" });
    expect(screen.getByLabelText("Item Type")).toHaveValue("");
    expect(screen.getByLabelText("Item Description")).toHaveValue("");
    expect(screen.queryByRole("radio", { name: /^Capital One/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /^Everyday Bank/ })).not.toBeChecked();
    expect(screen.getByText(/^3 items on other bureaus. reports are not shown\./)).toBeInTheDocument();
  });

  it("keeps a picked item whose bureau was not recorded when the bureau changes", async () => {
    await openItemStep();
    fireEvent.click(await screen.findByRole("radio", { name: /^Lakeside Lending/ }));

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    chooseBureau(/Equifax/);

    expect(await screen.findByRole("radio", { name: /^Lakeside Lending/ })).toBeChecked();
    expect(screen.getByLabelText("Item Description")).toHaveValue("Lakeside Lending, 60 days late");
  });

  it("says plainly when nothing on the report is disputable, and still takes a description", async () => {
    reportItems(200, { items: [] });
    await openItemStep();

    expect(await screen.findByText("Nothing on your report is disputable right now")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Item Type"), { target: { value: "Other" } });
    fireEvent.change(screen.getByLabelText("Item Description"), { target: { value: "A lender I never used" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("heading", { name: "Dispute Reason" })).toBeInTheDocument();
  });

  it("says when nothing on the chosen bureau's report is disputable", async () => {
    reportItems(200, { items: [EVERYDAY_BANK] });
    await openItemStep();

    expect(await screen.findByText("Nothing on your Experian report is disputable right now")).toBeInTheDocument();
    expect(screen.getByText(/^1 item on another bureau.s report is not shown\./)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("stops the description and the reason at the lengths the letter route accepts", async () => {
    await openItemStep();
    expect(screen.getByLabelText("Item Description")).toHaveAttribute("maxLength", "1000");
    expect(screen.getByText(/^Leave out account numbers/)).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("radio", { name: /^Capital One/ }));
    await giveReason("This was paid on time");

    expect(screen.getByLabelText("Detailed Reason")).toHaveAttribute("maxLength", "2000");
  });

  it("does not read a failed load as an empty report, and can try again", async () => {
    reportItems(503, { error: "Service unavailable", message: "Failed to get disputable items" });
    await openItemStep();

    expect(await screen.findByText("Your report items could not be loaded")).toBeInTheDocument();
    expect(screen.queryByText("Nothing on your report is disputable right now")).toBeNull();
    expect(screen.getByLabelText("Item Description")).toBeEnabled();

    reportItems(200, { items: ITEMS });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByText("Loading the items on your report...")).toBeInTheDocument();
    expect(await screen.findByRole("group", { name: "Items on your Experian report" })).toBeInTheDocument();
    expect(screen.queryByText("Your report items could not be loaded")).toBeNull();
  });

  it("treats an answer without items as a failed load", async () => {
    reportItems(200, { error: "unexpected" });
    await openItemStep();

    expect(await screen.findByText("Your report items could not be loaded")).toBeInTheDocument();
  });

  it("treats no answer at all as a failed load", async () => {
    server.use(rest.get(ITEMS_URL, (_req, res) => res.networkError("Failed to connect")));
    await openItemStep();

    expect(await screen.findByText("Your report items could not be loaded")).toBeInTheDocument();
  });

  it("asks a signed-out visitor to log in, and asks for no report items", () => {
    // A pass-through observer: effects run inside render, so any request the
    // form makes has been made by the time render returns.
    const requests = jest.spyOn(global, "fetch");
    mockUserId = null;

    render(<CreateDisputeForm />);

    expect(screen.getByText("Please log in to create a dispute.")).toBeInTheDocument();
    expect(requests).not.toHaveBeenCalled();
  });

  it("shows that the items are loading until they arrive", async () => {
    const release = holdItems();
    await openItemStep();

    expect(screen.getByText("Loading the items on your report...")).toBeInTheDocument();
    release();

    expect(await screen.findByText("Nothing on your report is disputable right now")).toBeInTheDocument();
    expect(screen.queryByText("Loading the items on your report...")).toBeNull();
  });

  it("never shows one user's items to the next user on this device", async () => {
    const { rerender } = render(<CreateDisputeForm />);
    chooseBureau(/Experian/);
    await screen.findByRole("group", { name: "Items on your Experian report" });

    const release = holdItems();
    mockUserId = "user-2";
    rerender(<CreateDisputeForm />);

    expect(screen.getByText("Loading the items on your report...")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /^Capital One/ })).toBeNull();
    release();
    expect(await screen.findByText("Nothing on your report is disputable right now")).toBeInTheDocument();
  });
});

describe("moving through the form", () => {
  it("asks for the bureau before the item", () => {
    render(<CreateDisputeForm />);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Please select a bureau");
    expect(screen.queryByRole("heading", { name: "Item Information" })).toBeNull();
  });

  it("asks for the item type, then its description, before the reason", async () => {
    await openItemStep();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please enter the item type");

    fireEvent.change(screen.getByLabelText("Item Type"), { target: { value: "Other" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please enter the item description");
    expect(screen.queryByRole("heading", { name: "Dispute Reason" })).toBeNull();
  });

  it("fills the reason from a common reason", async () => {
    await openItemStep();
    fireEvent.click(await screen.findByRole("radio", { name: /^Capital One/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Dispute Reason" });

    fireEvent.change(screen.getByLabelText("Common Reasons (Optional)"), {
      target: { value: "Incorrect payment history" },
    });

    expect(screen.getByLabelText("Detailed Reason")).toHaveValue("Incorrect payment history");
  });
});

describe("writing the letter", () => {
  const zone = process.env.TZ;
  let asked: unknown[] = [];

  beforeAll(() => {
    // West of UTC, where the user's evening is already tomorrow in UTC.
    process.env.TZ = "America/Los_Angeles";
  });
  afterAll(() => {
    process.env.TZ = zone;
  });
  beforeEach(() => {
    // Only the clock is faked: MSW answers on real promises and timers.
    jest.useFakeTimers({
      now: new Date(2026, 9, 23, 21, 30),
      doNotFake: [
        "nextTick", "queueMicrotask", "setImmediate", "clearImmediate",
        "setTimeout", "clearTimeout", "setInterval", "clearInterval",
        "requestAnimationFrame", "cancelAnimationFrame",
      ],
    });
    asked = [];
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  function letterAnswer(status: number, body: Record<string, unknown>) {
    server.use(
      rest.post(GENERATE_URL, async (req, res, ctx) => {
        asked.push(await req.json());
        return res(ctx.status(status), ctx.json(body));
      }),
    );
  }

  async function reachLetterStep() {
    await openItemStep();
    fireEvent.click(await screen.findByRole("radio", { name: /^Capital One/ }));
    await giveReason("This was paid on time");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Your Letter" });
  }

  it("says where the name and address come from, and asks for neither", async () => {
    await reachLetterStep();

    expect(
      screen.getByText(/signed with the name in your profile, and the address there is its return address/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check them in Settings → Profile" })).toHaveAttribute(
      "href",
      "/settings/profile",
    );
    expect(screen.queryByPlaceholderText("John Doe")).toBeNull();
    expect(screen.queryByLabelText(/address/i)).toBeNull();
  });

  it("asks for the letter from what the dispute is, dated the user's own day", async () => {
    letterAnswer(200, { success: true, data: { disputeLetter: "THE SIGNED LETTER" } });
    await reachLetterStep();

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    await screen.findByRole("heading", { name: "Review & Submit" });
    expect(asked).toEqual([
      {
        mode: "ai",
        bureau: "experian",
        itemType: "Credit Card",
        itemDescription: "Capital One, 30 days late, balance $1,200.55",
        reason: "This was paid on time",
        letterDate: "2026-10-23",
      },
    ]);
    expect(screen.getByLabelText("Dispute Letter (Editable)")).toHaveValue("THE SIGNED LETTER");
  });

  it("sends the last four account digits when the user gives them", async () => {
    letterAnswer(200, { success: true, data: { disputeLetter: "THE SIGNED LETTER" } });
    await reachLetterStep();
    fireEvent.change(screen.getByLabelText("Last four digits of the account (optional)"), {
      target: { value: "4821" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    await screen.findByRole("heading", { name: "Review & Submit" });
    expect(asked).toEqual([expect.objectContaining({ accountNumber: "4821" })]);
  });

  it("asks for four digits before writing anything", async () => {
    letterAnswer(200, { success: true, data: { disputeLetter: "THE SIGNED LETTER" } });
    await reachLetterStep();
    fireEvent.change(screen.getByLabelText("Last four digits of the account (optional)"), {
      target: { value: "48" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Enter the last four digits of the account number");
    expect(asked).toEqual([]);
  });

  it("links to the profile when it cannot sign the letter", async () => {
    letterAnswer(422, {
      success: false,
      error:
        "A dispute letter is signed with your full name and carries your address as its return address. Add your address in Settings → Profile.",
      reason: "profile_incomplete",
      missing: ["address"],
    });
    await reachLetterStep();

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Add your address in Settings → Profile.");
    expect(within(alert).getByRole("link", { name: "Open Settings → Profile" })).toHaveAttribute(
      "href",
      "/settings/profile",
    );
    expect(screen.getByRole("heading", { name: "Your Letter" })).toBeInTheDocument();
  });

  it("shows the route's own error when the letter is not written, and offers no profile link", async () => {
    letterAnswer(402, { success: false, error: "Insufficient credits", code: "INSUFFICIENT_CREDITS" });
    await reachLetterStep();

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Insufficient credits");
    expect(within(alert).queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: "Generate Dispute Letter with AI" })).toBeEnabled();
  });

  it("names the failure when the answer is not the route's", async () => {
    server.use(rest.post(GENERATE_URL, (_req, res, ctx) => res(ctx.status(502), ctx.text("<html>Bad gateway</html>"))));
    await reachLetterStep();

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't write your letter. Try again.");
  });

  it("does not take a blank letter for a letter", async () => {
    letterAnswer(200, { success: true, data: { disputeLetter: "  " } });
    await reachLetterStep();

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't write your letter. Try again.");
    expect(screen.queryByRole("heading", { name: "Review & Submit" })).toBeNull();
  });

  it("says the letter is written, in a status that was there before it", async () => {
    letterAnswer(200, { success: true, data: { disputeLetter: "THE LETTER" } });
    await reachLetterStep();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("");

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    await screen.findByRole("heading", { name: "Review & Submit" });
    expect(status).toHaveTextContent("Your letter is written. Read it before you create the dispute.");
  });

  it("asks for one letter however quickly the button is pressed", async () => {
    letterAnswer(200, { success: true, data: { disputeLetter: "THE LETTER" } });
    await reachLetterStep();
    const button = screen.getByRole("button", { name: "Generate Dispute Letter with AI" });

    fireEvent.click(button);
    fireEvent.click(button);

    await screen.findByRole("heading", { name: "Review & Submit" });
    expect(asked).toHaveLength(1);
  });

  it("does not take an answer without a letter as one", async () => {
    letterAnswer(200, { success: true, data: {} });
    await reachLetterStep();

    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't write your letter. Try again.");
    expect(screen.queryByRole("heading", { name: "Review & Submit" })).toBeNull();
  });

  // Changed while the letter was written, the digits left a letter written for
  // the old ones: hidden, so step 5 opened blank and could file it (9b round 2).
  it("keeps the last four digits as they were while the letter is written", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      rest.post(GENERATE_URL, async (_req, res, ctx) => {
        await held;
        return res(ctx.json({ success: true, data: { disputeLetter: "THE LETTER" } }));
      }),
    );
    await reachLetterStep();
    const digits = screen.getByLabelText("Last four digits of the account (optional)");
    fireEvent.change(digits, { target: { value: "1234" } });

    fireEvent.click(screen.getByRole("button", { name: /Generate Dispute Letter with AI/ }));

    expect(digits).toBeDisabled();
    release();
    expect(await screen.findByLabelText("Dispute Letter (Editable)")).toHaveValue("THE LETTER");
  });

  it("says no letter is written once the user clears it", async () => {
    letterAnswer(200, { success: true, data: { disputeLetter: "THE LETTER" } });
    await reachLetterStep();
    const status = screen.getByRole("status");
    fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter with AI" }));
    const letter = await screen.findByLabelText("Dispute Letter (Editable)");

    fireEvent.change(letter, { target: { value: "  " } });

    expect(status).toHaveTextContent("");
  });

  it("announces the same failure again as a new alert", async () => {
    letterAnswer(200, { success: true, data: { disputeLetter: "THE LETTER" } });
    await reachLetterStep();
    fireEvent.change(screen.getByLabelText("Last four digits of the account (optional)"), {
      target: { value: "12" },
    });
    const generateButton = screen.getByRole("button", { name: "Generate Dispute Letter with AI" });
    fireEvent.click(generateButton);
    const first = screen.getByRole("alert");

    fireEvent.click(generateButton);

    const second = screen.getByRole("alert");
    expect(second).toHaveTextContent("Enter the last four digits of the account number");
    expect(second).not.toBe(first);
    expect(asked).toHaveLength(0);
  });
});

describe("filing the dispute", () => {
  async function reachReview() {
    await openItemStep();
    fireEvent.click(await screen.findByRole("radio", { name: /^Capital One/ }));
    await giveReason("This was paid on time");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(await screen.findByRole("button", { name: "Generate Dispute Letter with AI" }));
    await screen.findByRole("heading", { name: "Review & Submit" });
  }

  it("files one dispute, as shown, and opens it", async () => {
    disputesAnswer(200, { success: true, data: { id: "d-1" } });
    await reachReview();

    fireEvent.click(screen.getByRole("button", { name: "Create Dispute" }));

    await waitFor(() => expect(mockPushes).toEqual(["/disputes/d-1"]));
    expect(filed).toEqual([
      {
        bureau: "experian",
        itemType: "Credit Card",
        itemDescription: "Capital One, 30 days late, balance $1,200.55",
        reason: "This was paid on time",
        letterContent: "THE LETTER",
      },
    ]);
    // The page is leaving: a second click would file a second dispute.
    expect(screen.getByRole("button", { name: "Creating..." })).toBeDisabled();
  });

  it("files the letter as the user edited it", async () => {
    disputesAnswer(200, { success: true, data: { id: "d-3" } });
    await reachReview();
    fireEvent.change(screen.getByLabelText("Dispute Letter (Editable)"), {
      target: { value: "THE LETTER, CORRECTED" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Create Dispute" }));

    await waitFor(() => expect(mockPushes).toEqual(["/disputes/d-3"]));
    expect(filed).toEqual([expect.objectContaining({ letterContent: "THE LETTER, CORRECTED" })]);
  });

  it("files a dispute described by hand and opens it", async () => {
    disputesAnswer(200, { success: true, data: { id: "d-9" } });
    render(<CreateDisputeForm />);
    chooseBureau(/TransUnion/);
    fireEvent.change(await screen.findByLabelText("Item Type"), { target: { value: "Other" } });
    fireEvent.change(screen.getByLabelText("Item Description"), {
      target: { value: "A lender I never used" },
    });
    await giveReason("Not my account");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(await screen.findByRole("button", { name: "Generate Dispute Letter with AI" }));
    await screen.findByRole("heading", { name: "Review & Submit" });

    fireEvent.click(screen.getByRole("button", { name: "Create Dispute" }));

    await waitFor(() => expect(mockPushes).toEqual(["/disputes/d-9"]));
    expect(filed).toEqual([
      {
        bureau: "transunion",
        itemType: "Other",
        itemDescription: "A lender I never used",
        reason: "Not my account",
        letterContent: "THE LETTER",
      },
    ]);
  });

  it("shows the route's own error when the dispute is not filed, and stays put", async () => {
    disputesAnswer(500, { success: false, error: "Failed to create dispute" });
    await reachReview();

    fireEvent.click(screen.getByRole("button", { name: "Create Dispute" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to create dispute");
    expect(mockPushes).toEqual([]);
    expect(screen.getByRole("heading", { name: "Review & Submit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Dispute" })).toBeEnabled();
  });

  it("names the failure when the answer is not the route's", async () => {
    server.use(rest.post(DISPUTES_URL, (_req, res, ctx) => res(ctx.status(502), ctx.text("<html>Bad gateway</html>"))));
    await reachReview();

    fireEvent.click(screen.getByRole("button", { name: "Create Dispute" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't create the dispute. Try again.");
    expect(mockPushes).toEqual([]);
  });

  it("does not report a dispute as filed when the answer names none", async () => {
    disputesAnswer(200, { success: true, data: {} });
    await reachReview();

    fireEvent.click(screen.getByRole("button", { name: "Create Dispute" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't create the dispute. Try again.");
    expect(mockPushes).toEqual([]);
  });

  it("offers no draft before there is a reason to file", async () => {
    await openItemStep();

    expect(screen.queryByRole("button", { name: "Save Draft" })).toBeNull();
  });

  it("asks for the reason before saving a draft, since a dispute needs one", async () => {
    disputesAnswer(200, { success: true, data: { id: "d-2" } });
    await openItemStep();
    fireEvent.click(await screen.findByRole("radio", { name: /^ABC Collections/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Dispute Reason" });

    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Please enter the dispute reason");
    expect(filed).toEqual([]);
  });

  it("saves a draft without inventing a letter, and opens it", async () => {
    disputesAnswer(200, { success: true, data: { id: "d-2" } });
    await openItemStep();
    fireEvent.click(await screen.findByRole("radio", { name: /^ABC Collections/ }));
    await giveReason("Never my account");

    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

    await waitFor(() => expect(mockPushes).toEqual(["/disputes/d-2"]));
    expect(filed).toEqual([
      {
        bureau: "experian",
        itemType: "Collection Account",
        itemDescription: "ABC Collections, in collection, balance $450.00",
        reason: "Never my account",
        letterContent: "",
      },
    ]);
  });

  // A draft is filed with the letter only while the dispute is the one it was written for.
  it("saves no letter with a draft whose reason changed after the letter was written", async () => {
    disputesAnswer(200, { success: true, data: { id: "d-4" } });
    await reachReview();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.change(await screen.findByPlaceholderText(/Provide a detailed explanation/), {
      target: { value: "Paid in full, on time" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    fireEvent.click(await screen.findByRole("button", { name: "Save Draft" }));

    await waitFor(() => expect(mockPushes).toEqual(["/disputes/d-4"]));
    expect(filed).toEqual([
      expect.objectContaining({ reason: "Paid in full, on time", letterContent: "" }),
    ]);
  });

  it.each([
    [
      "the last four digits",
      async () => {
        fireEvent.change(screen.getByLabelText("Last four digits of the account (optional)"), {
          target: { value: "9876" },
        });
      },
    ],
    [
      "the item description",
      async () => {
        fireEvent.click(screen.getByRole("button", { name: "Back" })); // 4 -> 3
        fireEvent.click(screen.getByRole("button", { name: "Back" })); // 3 -> 2
        fireEvent.change(await screen.findByLabelText("Item Description"), {
          target: { value: "Capital One, reported late in error" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Next" })); // 2 -> 3
        fireEvent.click(screen.getByRole("button", { name: "Next" })); // 3 -> 4
      },
    ],
    [
      "the item type",
      async () => {
        fireEvent.click(screen.getByRole("button", { name: "Back" }));
        fireEvent.click(screen.getByRole("button", { name: "Back" }));
        fireEvent.change(await screen.findByLabelText("Item Type"), { target: { value: "Auto Loan" } });
        fireEvent.click(screen.getByRole("button", { name: "Next" }));
        fireEvent.click(screen.getByRole("button", { name: "Next" }));
      },
    ],
  ])("saves no letter with a draft once %s changed", async (_label, change) => {
    disputesAnswer(200, { success: true, data: { id: "d-6" } });
    await reachReview();
    fireEvent.click(screen.getByRole("button", { name: "Back" })); // 5 -> 4
    await screen.findByRole("heading", { name: "Your Letter" });

    await change();
    fireEvent.click(await screen.findByRole("button", { name: "Save Draft" }));

    await waitFor(() => expect(mockPushes).toEqual(["/disputes/d-6"]));
    expect(filed).toEqual([expect.objectContaining({ letterContent: "" })]);
  });

  it("keeps the letter with a draft when nothing it was written from changed", async () => {
    disputesAnswer(200, { success: true, data: { id: "d-5" } });
    await reachReview();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    fireEvent.click(await screen.findByRole("button", { name: "Save Draft" }));

    await waitFor(() => expect(mockPushes).toEqual(["/disputes/d-5"]));
    expect(filed).toEqual([expect.objectContaining({ letterContent: "THE LETTER" })]);
  });

  it("names a failed draft", async () => {
    disputesAnswer(500, { success: false });
    await openItemStep();
    fireEvent.click(await screen.findByRole("radio", { name: /^ABC Collections/ }));
    await giveReason("Never my account");

    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't save the draft. Try again.");
    expect(mockPushes).toEqual([]);
    expect(screen.getByRole("button", { name: "Save Draft" })).toBeEnabled();
  });
});
