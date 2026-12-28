/** Bill negotiation: scripts and a record. No saving is promised or invented. */

import React from "react";
import { router } from "expo-router";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

const mockOverview = jest.fn();
const mockPrepare = jest.fn();
const mockRecord = jest.fn();
jest.mock("../../services/api/financial", () => ({
  billNegotiationApi: {
    getOverview: () => mockOverview(),
    prepare: (...a: unknown[]) => mockPrepare(...a),
    recordAttempt: (...a: unknown[]) => mockRecord(...a),
  },
}));

import BillNegotiatorScreen from "../../../app/financial-intelligence/bill-negotiator";

const bill = {
  billId: "b1",
  merchantName: "Acme Internet",
  category: "internet",
  currentAmount: 80,
};
const negotiation = {
  id: "n1",
  merchantName: "Acme Internet",
  currentAmount: 80,
  targetAmount: 60,
  attempts: 0,
  scripts: { phone: "Phone words", email: "Email words", chat: "Chat words" },
};

beforeEach(() => {
  mockOverview.mockResolvedValue({
    success: true,
    data: { bills: [bill], active: [] },
  });
  mockPrepare.mockResolvedValue({ success: true, data: negotiation });
});

const show = (active: unknown[], bills: unknown[] = []) => {
  mockOverview.mockResolvedValue({ success: true, data: { bills, active } });
  render(<BillNegotiatorScreen />);
};

it("shows no estimated saving or success rate", async () => {
  render(<BillNegotiatorScreen />);
  expect(await screen.findByText("Acme Internet")).toBeTruthy();
  expect(screen.queryByText(/%|save \$|success rate/i)).toBeNull();
  expect(screen.getByText(/we do not contact the company/)).toBeTruthy();
});

it.each([
  ["refused", () => mockOverview.mockResolvedValueOnce({ success: false })],
  ["lost", () => mockOverview.mockRejectedValueOnce(new Error("offline"))],
])("shows an error with a retry when the read is %s", async (_name, fail) => {
  fail();
  render(<BillNegotiatorScreen />);
  fireEvent.press(await screen.findByText("Try Again"));
  expect(await screen.findByText("Acme Internet")).toBeTruthy();
});

it("says there is nothing to ask about, with a way on", async () => {
  show([]);
  fireEvent.press(await screen.findByText("Go to your bills"));
  expect(router.push).toHaveBeenCalledWith("/financial/bills");
});

describe("writing scripts", () => {
  async function ask(target: string) {
    fireEvent.press(
      await screen.findByLabelText("Prepare to ask Acme Internet"),
    );
    fireEvent.changeText(
      screen.getByLabelText("Target amount for Acme Internet"),
      target,
    );
    fireEvent.press(screen.getByText("Write my scripts"));
  }

  it.each(["", "80", "95"])("refuses a target of '%s'", async (target) => {
    render(<BillNegotiatorScreen />);
    await ask(target);
    expect(
      await screen.findByText("Enter an amount below $80.00."),
    ).toBeTruthy();
    expect(mockPrepare).not.toHaveBeenCalled();
  });

  it("uses the user's own target and moves the bill into progress", async () => {
    render(<BillNegotiatorScreen />);
    await ask("60");
    expect(await screen.findByText("Phone words")).toBeTruthy();
    expect(mockPrepare).toHaveBeenCalledWith("b1", 60);
    expect(screen.queryByText("Prepare to ask")).toBeNull();
    fireEvent.press(screen.getByText("Email"));
    expect(screen.getByText("Email words")).toBeTruthy();
  });

  it("says when the scripts were not written", async () => {
    mockPrepare.mockRejectedValue(new Error("offline"));
    render(<BillNegotiatorScreen />);
    await ask("60");
    expect(
      await screen.findByText("We could not write your scripts. Try again."),
    ).toBeTruthy();
  });
});

describe("recording an attempt", () => {
  it("asks how it went, and for the price when there was an offer", async () => {
    show([negotiation]);
    fireEvent.press(await screen.findByText("Save"));
    expect(screen.getByText("Choose how it went.")).toBeTruthy();
    fireEvent.press(screen.getByText("They offered something"));
    fireEvent.press(screen.getByText("Save"));
    expect(screen.getByText("Enter the price they offered.")).toBeTruthy();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("closes the bill once they agreed", async () => {
    mockRecord.mockResolvedValue({
      success: true,
      data: { ...negotiation, attempts: 1 },
    });
    show([negotiation]);
    fireEvent.press(await screen.findByText("They agreed"));
    fireEvent.changeText(screen.getByLabelText("Price they offered"), "65");
    fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText("Saved for Acme Internet.")).toBeTruthy();
    expect(mockRecord).toHaveBeenCalledWith("n1", {
      method: "phone",
      outcome: "success",
      offeredAmount: 65,
    });
    expect(screen.queryByText("Phone words")).toBeNull();
  });

  it.each([
    [1, "1 attempt recorded"],
    [2, "2 attempts recorded"],
  ])("keeps a refused bill open after %s", async (attempts, text) => {
    mockRecord.mockResolvedValue({
      success: true,
      data: { ...negotiation, attempts },
    });
    show([
      negotiation,
      { ...negotiation, id: "n2", merchantName: "Other", scripts: null },
    ]);
    fireEvent.press((await screen.findAllByText("They said no"))[0]);
    fireEvent.press(screen.getAllByText("Save")[0]);
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("never says it saved when it did not", async () => {
    mockRecord.mockRejectedValue(new Error("offline"));
    show([negotiation]);
    fireEvent.press(await screen.findByText("Waiting to hear back"));
    fireEvent.press(screen.getByText("Save"));
    expect(
      await screen.findByText("We could not save that. Try again."),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/^Saved for/)).toBeNull());
  });
});
