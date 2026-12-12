/**
 * The goodwill letter form: what it sends, and what the user sees back.
 * The route is the only thing stood in for, at the network (MSW).
 *
 * Until 2026-10-23 the form posted a hardcoded "User Name" and
 * "123 Main St, City, ST 12345", sent the account digits under the wrong key,
 * read the letter from a field the route does not return, and showed an
 * invented "Estimated Success Rate".
 */

import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import GoodwillLetterGenerator from "../GoodwillLetterGenerator";
import {
  CUSTOMER_FOR_VALUES,
  OTHER_LATE_PAYMENTS_VALUES,
} from "@/lib/credit-repair/goodwill-letter";

const ROUTE = "http://localhost/api/credit-repair/goodwill";

let posted: unknown;

// 21:30 in Los Angeles is already tomorrow in UTC, which is the day a letter
// dated by the server's clock would carry.
const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "America/Los_Angeles";
});
afterAll(() => {
  process.env.TZ = zone;
});

function respondWith(status: number, body: Record<string, unknown>) {
  server.use(
    rest.post(ROUTE, async (req, res, ctx) => {
      posted = await req.json();
      return res(ctx.status(status), ctx.json(body));
    }),
  );
}

function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillRequired() {
  fill(/creditor name/i, "Everyday Bank");
  fill(/account number/i, "4821");
  fill(/late payment date/i, "2024-06-15");
  fill(/reason for late payment/i, "Medical Emergency");
}

function submit() {
  fireEvent.click(
    screen.getByRole("button", { name: /generate goodwill letter/i }),
  );
}

beforeEach(() => {
  posted = undefined;
  // Only the clock: the letter is dated with the user's own calendar day.
  jest.useFakeTimers({
    now: new Date(2026, 9, 23, 21, 30),
    doNotFake: [
      "nextTick",
      "queueMicrotask",
      "setImmediate",
      "clearImmediate",
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("GoodwillLetterGenerator", () => {
  it("sends the user's own answers and nothing standing in for them", async () => {
    respondWith(201, {
      success: true,
      data: { id: "letter-1", letterContent: "THE LETTER" },
    });
    render(<GoodwillLetterGenerator />);

    fillRequired();
    fill(/how long have you been a customer/i, "5+");
    fill(/other late payments/i, "none");
    fill(/what happened/i, "  I was in hospital for three weeks.  ");
    submit();

    expect(await screen.findByText("THE LETTER")).toBeInTheDocument();
    expect(posted).toEqual({
      creditorName: "Everyday Bank",
      accountNumber: "4821",
      latePaymentDate: "2024-06-15",
      letterDate: "2026-10-23",
      reason: "Medical Emergency",
      customerFor: "5+",
      otherLatePayments: "none",
      circumstances: "I was in hospital for three weeks.",
    });
  });

  it("states no history the user did not choose", async () => {
    // These used to default to "1-2 years" and "Excellent (no other late
    // payments)", so an untouched form put both claims in a signed letter.
    respondWith(201, { success: true, data: { letterContent: "THE LETTER" } });
    render(<GoodwillLetterGenerator />);

    fillRequired();
    submit();

    await screen.findByText("THE LETTER");
    expect(posted).toEqual({
      creditorName: "Everyday Bank",
      accountNumber: "4821",
      latePaymentDate: "2024-06-15",
      letterDate: "2026-10-23",
      reason: "Medical Emergency",
    });
  });

  it("sends the user to Settings → Profile when their name or address is missing", async () => {
    respondWith(422, {
      error:
        "A goodwill letter is signed with your full name and carries your address as its return address. Add your mailing address in Settings → Profile.",
      reason: "profile_incomplete",
      missing: ["address"],
    });
    render(<GoodwillLetterGenerator />);

    fillRequired();
    submit();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Add your mailing address in Settings → Profile.",
    );
    expect(
      within(alert).getByRole("link", { name: /settings → profile/i }),
    ).toHaveAttribute("href", "/settings/profile");
    expect(
      screen.getByText(/fill out the form to generate your goodwill letter/i),
    ).toBeInTheDocument();
  });

  it("shows the route's own error, keeps what the user typed, and offers no profile link", async () => {
    respondWith(500, { error: "Failed to create goodwill letter" });
    render(<GoodwillLetterGenerator />);

    fillRequired();
    submit();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Failed to create goodwill letter");
    expect(within(alert).queryByRole("link")).toBeNull();
    expect(screen.getByLabelText(/creditor name/i)).toHaveValue("Everyday Bank");
    expect(
      screen.getByRole("button", { name: /generate goodwill letter/i }),
    ).toBeEnabled();
  });

  it("says the letter could not be written when the answer is not the route's", async () => {
    server.use(
      rest.post(ROUTE, (_req, res, ctx) =>
        res(ctx.status(502), ctx.text("<html>Bad gateway</html>")),
      ),
    );
    render(<GoodwillLetterGenerator />);

    fillRequired();
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't write your letter. Try again.",
    );
  });

  it("falls back to a plain message when an error names nothing", async () => {
    respondWith(500, {});
    render(<GoodwillLetterGenerator />);

    fillRequired();
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't write your letter. Try again.",
    );
  });

  it("claims no success rate", () => {
    render(<GoodwillLetterGenerator />);

    expect(screen.queryByText(/success rate/i)).toBeNull();
    expect(screen.queryByText(/\d+%/)).toBeNull();
  });

  it("offers only answers the route accepts", () => {
    render(<GoodwillLetterGenerator />);

    const values = (label: RegExp) =>
      Array.from(
        (screen.getByLabelText(label) as HTMLSelectElement).options,
        (option) => option.value,
      );
    expect(values(/how long have you been a customer/i)).toEqual([
      "",
      ...CUSTOMER_FOR_VALUES,
    ]);
    expect(values(/other late payments/i)).toEqual([
      "",
      ...OTHER_LATE_PAYMENTS_VALUES,
    ]);
  });
});
