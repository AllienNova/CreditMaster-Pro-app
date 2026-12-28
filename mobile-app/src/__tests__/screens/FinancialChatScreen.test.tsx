/** Money chat: saved history, and nothing typed is lost when a send fails. */

import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

const mockLatest = jest.fn();
const mockCreate = jest.fn();
const mockMessages = jest.fn();
const mockSend = jest.fn();
jest.mock("../../services/api/financialChat", () => ({
  MAX_CHAT_CHARS: 4000,
  financialChatApi: {
    getLatestSessionId: () => mockLatest(),
    createSession: () => mockCreate(),
    getMessages: (...a: unknown[]) => mockMessages(...a),
    send: (...a: unknown[]) => mockSend(...a),
  },
}));

import FinancialChatScreen from "../../../app/financial-intelligence/chat";

const msg = (id: string, role: string, content: string, second: number) => ({
  id,
  role,
  content,
  timestamp: `2026-08-01T00:00:0${second}Z`,
});
const FAILED = "We could not load your conversation.";

beforeEach(() => {
  mockLatest.mockResolvedValue({ success: true, data: "s1" });
  mockMessages.mockResolvedValue({
    success: true,
    data: [
      msg("b", "assistant", "You spent less.", 2),
      msg("a", "user", "How did I do?", 1),
      msg("c", "system", "hidden prompt", 0),
    ],
  });
  mockCreate.mockResolvedValue({ success: true, data: "s2" });
  mockSend.mockImplementation(async (_id: string, content: string) => ({
    success: true,
    data: [msg("q", "user", content, 3), msg("r", "assistant", "A reply", 4)],
  }));
});

async function type(text: string) {
  fireEvent.changeText(await screen.findByLabelText("Your message"), text);
  fireEvent.press(screen.getByLabelText("Send"));
}

it("shows the saved conversation in order, without system text", async () => {
  render(<FinancialChatScreen />);
  const bubbles = await screen.findAllByLabelText(/^(You|Assistant): /);
  expect(bubbles.map((b) => b.props.accessibilityLabel)).toEqual([
    "You: How did I do?",
    "Assistant: You spent less.",
  ]);
  expect(screen.queryByText("hidden prompt")).toBeNull();
});

it.each([
  ["session list", () => mockLatest.mockResolvedValueOnce({ success: false })],
  ["messages", () => mockMessages.mockResolvedValueOnce({ success: false })],
  ["network", () => mockLatest.mockRejectedValueOnce(new Error("offline"))],
])("shows an error with a retry when the %s fails", async (_name, fail) => {
  fail();
  render(<FinancialChatScreen />);
  expect(await screen.findByText(FAILED)).toBeTruthy();
  fireEvent.press(screen.getByText("Try Again"));
  expect(await screen.findByText("You spent less.")).toBeTruthy();
});

it("creates a conversation only when there is something to send", async () => {
  mockLatest.mockResolvedValue({ success: true, data: null });
  render(<FinancialChatScreen />);
  expect(await screen.findByText("Ask about your money")).toBeTruthy();
  expect(mockCreate).not.toHaveBeenCalled();

  await type("  ");
  expect(mockCreate).not.toHaveBeenCalled();

  await type("Can I save more?");
  expect(await screen.findByText("A reply")).toBeTruthy();
  expect(mockSend).toHaveBeenCalledWith("s2", "Can I save more?");
});

it.each([
  ["is refused", () => mockSend.mockResolvedValueOnce({ success: false })],
  ["is lost", () => mockSend.mockRejectedValueOnce(new Error("offline"))],
])("puts the text back when a send %s", async (_name, fail) => {
  fail();
  render(<FinancialChatScreen />);
  await type("Can I save more?");
  expect(
    await screen.findByText("Your message was not sent. Try again."),
  ).toBeTruthy();
  expect(screen.getByDisplayValue("Can I save more?")).toBeTruthy();
});

it("keeps the text when a conversation cannot be created", async () => {
  mockCreate.mockResolvedValue({ success: false });
  render(<FinancialChatScreen />);
  fireEvent.press(await screen.findByText("New chat"));
  expect(screen.queryByText("You spent less.")).toBeNull();
  await type("Hello");
  await waitFor(() => expect(screen.getByDisplayValue("Hello")).toBeTruthy());
  expect(mockSend).not.toHaveBeenCalled();
});
