/**
 * The /ai-tools dispute letter writer. The route is the only thing stood in
 * for, at the network (MSW), and each stand-in answers as the real route does.
 *
 * Until 2026-10-24 the writer asked for a name, address and full account number
 * and sent them to the model in the request shape the route no longer reads;
 * it announced every copy as done without waiting for the clipboard, and a
 * compliance review without `risk_level` crashed the page. The letter is now
 * signed from the profile and the model writes only its body (ADR-0019).
 */

import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import DisputeGenerator from "../DisputeGenerator";

const GENERATE_URL = "http://localhost/api/disputes/generate";
const REVIEW = {
  compliant: false,
  issues: ["The letter does not ask for the results in writing"],
  recommendations: ["Ask for the results in writing"],
  risk_level: "medium",
};

let asked: unknown[] = [];

function letterAnswer(status: number, body: Record<string, unknown>) {
  server.use(
    rest.post(GENERATE_URL, async (req, res, ctx) => {
      asked.push(await req.json());
      return res(ctx.status(status), ctx.json(body));
    }),
  );
}

function written(extra: Record<string, unknown> = {}) {
  letterAnswer(200, {
    success: true,
    data: { disputeLetter: "THE SIGNED LETTER", mode: "ai", complianceReview: REVIEW, ...extra },
  });
}

function describeDispute() {
  fireEvent.change(screen.getByLabelText("Credit bureau"), { target: { value: "equifax" } });
  fireEvent.change(screen.getByLabelText("The item you are disputing"), {
    target: { value: "Capital One credit card, reported 30 days late in March 2024" },
  });
  fireEvent.change(screen.getByLabelText("Why you are disputing it"), {
    target: { value: "I paid on time" },
  });
}

function generate() {
  fireEvent.click(screen.getByRole("button", { name: "Generate Dispute Letter" }));
}

const zone = process.env.TZ;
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

describe("what the letter is written from", () => {
  it("says where the name and address come from, and asks for neither", () => {
    render(<DisputeGenerator />);

    expect(
      screen.getByText(/signed with the name in your profile, and the address there is its return address/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check them in Settings → Profile" })).toHaveAttribute(
      "href",
      "/settings/profile",
    );
    expect(screen.queryByLabelText(/name|address/i)).toBeNull();
    expect(screen.queryByText(/legally compliant/i)).toBeNull();
  });

  it("asks for the letter from what the dispute is, dated the user's own day", async () => {
    written();
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    expect(await screen.findByText("THE SIGNED LETTER")).toBeInTheDocument();
    expect(asked).toEqual([
      {
        mode: "ai",
        bureau: "equifax",
        itemDescription: "Capital One credit card, reported 30 days late in March 2024",
        reason: "I paid on time",
        letterDate: "2026-10-23",
        reviewCompliance: true,
      },
    ]);
  });

  it("sends more context and the last four account digits when the user gives them", async () => {
    written();
    render(<DisputeGenerator />);
    describeDispute();
    fireEvent.change(screen.getByLabelText("More context (optional)"), {
      target: { value: "  The payment cleared on March 3.  " },
    });
    fireEvent.change(screen.getByLabelText("Last four digits of the account (optional)"), {
      target: { value: "4821" },
    });

    generate();

    await screen.findByText("THE SIGNED LETTER");
    expect(asked).toEqual([
      expect.objectContaining({
        additionalContext: "The payment cleared on March 3.",
        accountNumber: "4821",
      }),
    ]);
  });

  it("stops each field at the length the route accepts", () => {
    render(<DisputeGenerator />);

    expect(screen.getByLabelText("The item you are disputing")).toHaveAttribute("maxLength", "1000");
    expect(screen.getByLabelText("Why you are disputing it")).toHaveAttribute("maxLength", "2000");
    expect(screen.getByLabelText("More context (optional)")).toHaveAttribute("maxLength", "2000");
    expect(screen.getByLabelText("Last four digits of the account (optional)")).toHaveAttribute(
      "maxLength",
      "4",
    );
  });
});

describe("asking before writing", () => {
  it.each([
    ["the bureau", "credit bureau", "Choose the bureau the letter goes to"],
    ["the item", "the item you are disputing", "Describe the item you are disputing"],
    ["the reason", "why you are disputing it", "Say why you are disputing it"],
  ])("asks for %s first", (_label, field, message) => {
    written();
    render(<DisputeGenerator />);
    describeDispute();
    fireEvent.change(screen.getByLabelText(new RegExp(`^${field}$`, "i")), {
      target: { value: field === "credit bureau" ? "" : "   " },
    });

    generate();

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(asked).toEqual([]);
  });

  it("asks for four digits before writing anything", () => {
    written();
    render(<DisputeGenerator />);
    describeDispute();
    fireEvent.change(screen.getByLabelText("Last four digits of the account (optional)"), {
      target: { value: "48" },
    });

    generate();

    expect(screen.getByRole("alert")).toHaveTextContent("Enter the last four digits of the account number");
    expect(asked).toEqual([]);
  });
});

describe("the answer", () => {
  it("shows the AI's compliance check as an AI's, not as legal advice", async () => {
    written();
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    const check = await screen.findByRole("region", { name: "AI compliance check: issues found" });
    expect(within(check).getByText("Risk level: Medium")).toBeInTheDocument();
    expect(within(check).getByText(REVIEW.issues[0])).toBeInTheDocument();
    expect(within(check).getByText(REVIEW.recommendations[0])).toBeInTheDocument();
    expect(within(check).getByText(/written by AI and is not legal advice/)).toBeInTheDocument();
  });

  it("says when the check finds issues it does not list", async () => {
    written({ complianceReview: { compliant: false, issues: [], recommendations: [], risk_level: "high" } });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    const check = await screen.findByRole("region", { name: "AI compliance check: issues found" });
    expect(within(check).getByText("The check did not list them.")).toBeInTheDocument();
  });

  it("says when the check found no issues", async () => {
    written({ complianceReview: { compliant: true, issues: [], recommendations: [], risk_level: "low" } });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    const check = await screen.findByRole("region", { name: "AI compliance check: no issues found" });
    expect(within(check).getByText("Risk level: Low")).toBeInTheDocument();
    expect(within(check).queryByRole("list")).toBeNull();
  });

  it.each([
    ["a check without its fields", { compliant: true }],
    ["a check with a risk level outside low, medium and high", { ...REVIEW, risk_level: "severe" }],
    ["a check whose issues are not text", { ...REVIEW, issues: [7] }],
    ["no check at all", null],
  ])("shows the letter without %s", async (_label, complianceReview) => {
    written({ complianceReview });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    expect(await screen.findByText("THE SIGNED LETTER")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /AI compliance check/ })).toBeNull();
  });

  it("links to the profile when it cannot sign the letter", async () => {
    letterAnswer(422, {
      success: false,
      error:
        "A dispute letter is signed with your full name and carries your address as its return address. Add your full name in Settings → Profile.",
      reason: "profile_incomplete",
      missing: ["fullName"],
    });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Add your full name in Settings → Profile.");
    expect(within(alert).getByRole("link", { name: "Open Settings → Profile" })).toHaveAttribute(
      "href",
      "/settings/profile",
    );
  });

  it("shows the route's own error, offers no profile link, and can try again", async () => {
    letterAnswer(402, { success: false, error: "Insufficient credits", code: "INSUFFICIENT_CREDITS" });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Insufficient credits");
    expect(within(alert).queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: "Generate Dispute Letter" })).toBeEnabled();
  });

  it("names the failure when the answer is not the route's", async () => {
    server.use(rest.post(GENERATE_URL, (_req, res, ctx) => res(ctx.status(502), ctx.text("<html>Bad gateway</html>"))));
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't write your letter. Try again.");
  });

  it("names the failure when the route's error says nothing", async () => {
    letterAnswer(500, { success: false, error: " " });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't write your letter. Try again.");
  });

  it("does not take a blank letter for a letter", async () => {
    written({ disputeLetter: "  \n " });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't write your letter. Try again.");
    expect(screen.queryByRole("region", { name: "Generated Dispute Letter" })).toBeNull();
  });

  it("says the letter is written, in a status that was there before it", async () => {
    written();
    render(<DisputeGenerator />);
    describeDispute();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("");

    generate();

    await waitFor(() => expect(status).toHaveTextContent("Your letter is written below."));
  });

  it("asks for one letter however quickly the button is pressed", async () => {
    written();
    render(<DisputeGenerator />);
    describeDispute();
    const button = screen.getByRole("button", { name: "Generate Dispute Letter" });

    fireEvent.click(button);
    fireEvent.click(button);

    await screen.findByText("THE SIGNED LETTER");
    expect(asked).toHaveLength(1);
  });

  it("drops the last letter while the next one is written", async () => {
    written();
    render(<DisputeGenerator />);
    describeDispute();
    generate();
    await screen.findByText("THE SIGNED LETTER");
    letterAnswer(502, { success: false });

    generate();

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't write your letter. Try again.");
    expect(screen.queryByText("THE SIGNED LETTER")).toBeNull();
  });
});

describe("keeping the letter", () => {
  async function writeLetter() {
    written();
    render(<DisputeGenerator />);
    describeDispute();
    generate();
    await screen.findByText("THE SIGNED LETTER");
  }

  // The note next to the Copy button, inside the letter.
  function letterStatus() {
    return within(screen.getByRole("region", { name: "Generated Dispute Letter" })).getByRole("status");
  }

  function clipboard(writeText: (text: string) => Promise<void>) {
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  }

  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  });

  it("says the letter is copied once the clipboard has it", async () => {
    const copied: string[] = [];
    clipboard((text) => {
      copied.push(text);
      return Promise.resolve();
    });
    await writeLetter();

    // The live region is there, empty, before anything is copied.
    expect(letterStatus()).toHaveTextContent("");

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    await waitFor(() => expect(letterStatus()).toHaveTextContent("Copied"));
    expect(copied).toEqual(["THE SIGNED LETTER"]);
  });

  it("says so when the clipboard refuses the letter", async () => {
    clipboard(() => Promise.reject(new Error("Write permission denied")));
    await writeLetter();

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    await waitFor(() =>
      expect(letterStatus()).toHaveTextContent(
        "Couldn't copy the letter. Select it and copy it yourself.",
      ),
    );
  });

  it("says so when the browser has no clipboard", async () => {
    await writeLetter();

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    await waitFor(() =>
      expect(letterStatus()).toHaveTextContent(
        "Couldn't copy the letter. Select it and copy it yourself.",
      ),
    );
  });

  // jsdom 26 has no Blob.text().
  function readText(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  }

  it("downloads the letter as a text file", async () => {
    await writeLetter();
    const saved: Blob[] = [];
    const clicked: string[] = [];
    // jsdom has neither; the browser's own stand in here.
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      if (obj instanceof Blob) saved.push(obj);
      return "blob:letter";
    };
    URL.revokeObjectURL = () => undefined;
    jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });

    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    expect(clicked).toEqual(["dispute-letter.txt"]);
    expect(saved).toHaveLength(1);
    expect(await readText(saved[0])).toBe("THE SIGNED LETTER");
  });
});

// A letter belongs to the details it was written from (round 2 of the 9b review).
describe("the letter and the details it was written from", () => {
  /** The status after the button, which says the letter has arrived. */
  function arrival() {
    return screen.getAllByRole("status")[0];
  }

  /** Holds the route's answer until the test lets it go. */
  function heldAnswer(body: Record<string, unknown>): () => void {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      rest.post(GENERATE_URL, async (_req, res, ctx) => {
        await held;
        return res(ctx.json(body));
      }),
    );
    return release;
  }

  it("hides the letter and its check once a detail changes, says so, and shows them again when it is changed back", async () => {
    written();
    render(<DisputeGenerator />);
    describeDispute();
    generate();
    await screen.findByText("THE SIGNED LETTER");

    fireEvent.change(screen.getByLabelText("Why you are disputing it"), {
      target: { value: "It is not my account" },
    });

    expect(screen.queryByText("THE SIGNED LETTER")).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.queryByRole("region", { name: /AI compliance check/ })).toBeNull();
    expect(arrival()).toHaveTextContent(
      "You changed the details after the letter was written. Write it again for these details.",
    );

    fireEvent.change(screen.getByLabelText("Why you are disputing it"), {
      target: { value: "I paid on time" },
    });

    expect(screen.getByText("THE SIGNED LETTER")).toBeInTheDocument();
  });

  it("keeps every detail as it was while the letter is written", async () => {
    const release = heldAnswer({
      success: true,
      data: { disputeLetter: "THE SIGNED LETTER", mode: "ai", complianceReview: REVIEW },
    });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    const fields = [
      "Credit bureau",
      "The item you are disputing",
      "Why you are disputing it",
      "More context (optional)",
      "Last four digits of the account (optional)",
    ];
    for (const label of fields) expect(screen.getByLabelText(label)).toBeDisabled();
    release();
    await screen.findByText("THE SIGNED LETTER");
    for (const label of fields) expect(screen.getByLabelText(label)).toBeEnabled();
  });

  it.each([
    [
      "issues it lists",
      REVIEW,
      "Your letter is written below. The compliance check found issues: they are listed above the letter.",
    ],
    [
      "no issues",
      { ...REVIEW, compliant: true, issues: [], recommendations: [] },
      "Your letter is written below. The compliance check found no issues.",
    ],
  ])("says with the letter that the compliance check found %s", async (_label, review, said) => {
    written({ complianceReview: review });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    await screen.findByText("THE SIGNED LETTER");
    expect(arrival()).toHaveTextContent(said);
  });

  it("counts a check that lists issues as having found them, whatever it calls the letter", async () => {
    written({ complianceReview: { ...REVIEW, compliant: true } });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    const check = await screen.findByRole("region", { name: "AI compliance check: issues found" });
    expect(within(check).getByText(REVIEW.issues[0])).toBeInTheDocument();
  });

  it("lists no blank issue, and says the check named none", async () => {
    written({ complianceReview: { ...REVIEW, issues: ["   "], recommendations: [""] } });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    const check = await screen.findByRole("region", { name: "AI compliance check: issues found" });
    expect(within(check).getByText("The check did not list them.")).toBeInTheDocument();
    expect(within(check).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("takes an answer that says it failed for a failure, even with a letter in it", async () => {
    letterAnswer(200, { success: false, error: "Rate limit exceeded", data: { disputeLetter: "L" } });
    render(<DisputeGenerator />);
    describeDispute();

    generate();

    expect(await screen.findByRole("alert")).toHaveTextContent("Rate limit exceeded");
    expect(screen.queryByText("L")).toBeNull();
  });

  it("announces the same failure again as a new alert", () => {
    render(<DisputeGenerator />);
    generate();
    const first = screen.getByRole("alert");

    generate();

    const second = screen.getByRole("alert");
    expect(second).toHaveTextContent("Choose the bureau the letter goes to");
    expect(second).not.toBe(first);
  });
});
