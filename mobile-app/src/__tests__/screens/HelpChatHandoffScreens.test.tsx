/** Help, chat and handoff: no invented support channel, reply or destination. */
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
} from "@testing-library/react-native";
import { Alert } from "react-native";

type Reply = { success: boolean; data?: unknown; error?: { message: string; code: string } };

/** What the API answers, by path without its query string. */
let mockReplies: Record<string, Reply | Promise<Reply>> = {};
const mockCalls: { method: string; path: string; body?: unknown }[] = [];
let mockParams: Record<string, string> = {};
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };

jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Redirect: "Redirect",
}));
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const call = (method: string) => async (path: string, body?: unknown) => {
    mockCalls.push({ method, path, body });
    const reply = mockReplies[`${method} ${path.split("?")[0]}`];
    if (!reply) throw new Error(`Unexpected request: ${method} ${path}`);
    return reply;
  };
  const api = {
    get: call("GET"),
    post: call("POST"),
    patch: call("PATCH"),
    delete: call("DELETE"),
  };
  return { __esModule: true, api, default: api, API_BASE_URL: "https://test/api" };
});

const ok = (data: unknown): Reply => ({ success: true, data });
const failed: Reply = {
  success: false,
  error: { message: "Server error", code: "HTTP_500" },
};
const press = (name: string | RegExp) =>
  fireEvent.press(screen.getByRole("button", { name }));

let alertSpy: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockReplies = {};
  mockCalls.length = 0;
  mockParams = {};
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(() => alertSpy.mockRestore());

const mockOpen = jest.fn();
jest.mock("../../utils/openExternalUrl", () => ({
  openExternalUrl: (url: string) => mockOpen(url),
}));

import ChatScreen from "../../../app/chat/index";
import HandoffScreen from "../../../app/handoff";
import ContactScreen from "../../../app/help/contact";
import FAQScreen from "../../../app/help/faq";
import GuideDetailScreen from "../../../app/help/guide-detail";
import GuidesScreen from "../../../app/help/guides";
import HelpScreen from "../../../app/help/index";
import { GUIDES } from "../../data/help";

beforeEach(() => mockOpen.mockResolvedValue(true));

describe("Help", () => {
  it("offers email only: no phone number and no live chat", () => {
    render(<HelpScreen />);
    expect(screen.queryByText(/call|phone|24\/7|live chat|creditpro/i)).toBeNull();
    for (const name of [/^FAQ/, /^Guides/, /^Contact support/, /^AI assistant/]) {
      press(name);
    }
    expect(mockRouter.push.mock.calls.flat()).toEqual([
      "/help/faq",
      "/help/guides",
      "/help/contact",
      "/financial-intelligence/chat",
    ]);
  });

  it("opens the email app and never says the message was sent", async () => {
    render(<ContactScreen />);
    press("Open in email app");
    expect(await screen.findByText("Write a message first.")).toBeTruthy();
    expect(mockOpen).not.toHaveBeenCalled();
    press("Billing Question");
    fireEvent.changeText(screen.getByLabelText("Message"), "Why & how?");
    press("Open in email app");
    expect(await screen.findByText("Finish in your email app")).toBeTruthy();
    expect(mockOpen).toHaveBeenCalledWith(
      "mailto:support@fynvita.com?subject=Billing%20Question&body=Why%20%26%20how%3F",
    );
    expect(screen.queryByText(/message sent|ticket|within \d/i)).toBeNull();
  });

  it("gives the address when the email app does not open", async () => {
    mockOpen.mockRejectedValue(new Error("no handler"));
    render(<ContactScreen />);
    fireEvent.changeText(screen.getByLabelText("Message"), "Hello");
    press("Open in email app");
    expect(await screen.findByText("Your email app did not open")).toBeTruthy();
    expect(screen.getByText(/support@fynvita\.com/)).toBeTruthy();
  });

  it("searches, filters and expands the FAQ", () => {
    render(<FAQScreen />);
    const question = "How do I file a dispute?";
    expect(screen.queryByText(/mail it to the credit bureau yourself/)).toBeNull();
    press(question);
    expect(screen.getByText(/mail it to the credit bureau yourself/)).toBeTruthy();
    press(question);
    expect(screen.queryByText(/mail it to the credit bureau yourself/)).toBeNull();
    press("Billing");
    expect(screen.queryByText(question)).toBeNull();
    expect(screen.getByText("What plans do you offer?")).toBeTruthy();
    press("All");
    fireEvent.changeText(screen.getByLabelText("Search questions"), "zzz");
    expect(screen.getByText("No answer matches that.")).toBeTruthy();
    press("Ask us directly");
    expect(mockRouter.push).toHaveBeenCalledWith("/help/contact");
  });

  it("lists only guides that can be read", () => {
    render(<GuidesScreen />);
    for (const { title } of GUIDES) {
      press(new RegExp(`^${title}`));
    }
    press("Frequently asked questions");
    expect(mockRouter.push.mock.calls.flat()).toEqual([
      ...GUIDES.map(({ id }) => `/help/guide-detail?id=${id}`),
      "/help/faq",
    ]);
  });

  it.each(GUIDES.map((guide) => [guide.id, guide] as const))(
    "shows the %s guide with its official sources",
    async (id, guide) => {
      mockParams = { id };
      mockOpen.mockResolvedValue(false);
      render(<GuideDetailScreen />);
      for (const { heading } of guide.sections) {
        expect(screen.getByText(heading)).toBeTruthy();
      }
      press(`${guide.sources[0].name}. Opens in your browser`);
      expect(
        await screen.findByText(new RegExp("The page did not open")),
      ).toBeTruthy();
      expect(mockOpen).toHaveBeenCalledWith(guide.sources[0].url);
    },
  );

  it("does not show some other guide for an unknown one", () => {
    mockParams = { id: "7" };
    render(<GuideDetailScreen />);
    expect(screen.getByText("We could not find that guide.")).toBeTruthy();
    press("See all guides");
    expect(mockRouter.replace).toHaveBeenCalledWith("/help/guides");
  });
});

describe("Chat", () => {
  const CHAT = "POST /ai/chat";
  const type = (text: string) => {
    fireEvent.changeText(screen.getByLabelText("Message"), text);
    press("Send message");
  };
  const sent = () =>
    mockCalls.map(({ body }) =>
      (body as { messages: { role: string; content: string }[] }).messages
        .filter(({ role }) => role !== "system")
        .map(({ content }) => content),
    );

  it("shows the reply the API gave and sends the conversation on", async () => {
    mockReplies[CHAT] = ok({ content: "Start with your income." });
    render(<ChatScreen />);
    expect(screen.queryByText("Online")).toBeNull();
    press("How do I start a budget?");
    expect(screen.getByLabelText("Waiting for an answer")).toBeTruthy();
    expect(await screen.findByText("Start with your income.")).toBeTruthy();
    type("And then?");
    await act(async () => undefined);
    expect(sent()[1]).toEqual([
      "How do I start a budget?",
      "Start with your income.",
      "And then?",
    ]);
  });

  it("shows no reply on failure and retries without repeating the question", async () => {
    mockReplies[CHAT] = failed;
    render(<ChatScreen />);
    type("Hi");
    expect(await screen.findByText(/No answer came back/)).toBeTruthy();
    expect(screen.queryByText("AI assistant", { exact: true })).toBeTruthy();
    mockReplies[CHAT] = ok({ content: "Hello." });
    press("Try Again");
    expect(await screen.findByText("Hello.")).toBeTruthy();
    expect(sent()).toEqual([["Hi"], ["Hi"]]);
    expect(screen.getAllByText("Hi")).toHaveLength(1);
  });

  it("treats a rejected request and an empty reply as failures", async () => {
    mockReplies[CHAT] = ok({ content: " " });
    render(<ChatScreen />);
    type("One");
    expect(await screen.findByText(/No answer came back/)).toBeTruthy();
    delete mockReplies[CHAT];
    type("Two");
    expect(await screen.findByText(/No answer came back/)).toBeTruthy();
    expect(sent()[1]).toEqual(["Two"]);
  });

  it("explains when there are not enough credits", async () => {
    mockReplies[CHAT] = {
      success: false,
      error: { message: "Insufficient credits", code: "HTTP_402" },
    };
    render(<ChatScreen />);
    type("Hi");
    expect(await screen.findByText(/not have enough AI credits/)).toBeTruthy();
    press("See your plan");
    expect(mockRouter.push).toHaveBeenCalledWith("/billing");
  });

  it("will not send an empty message, and counts near the limit", () => {
    render(<ChatScreen />);
    expect(
      screen.getByRole("button", { name: "Send message", disabled: true }),
    ).toBeTruthy();
    type("   ");
    expect(mockCalls).toHaveLength(0);
    fireEvent.changeText(screen.getByLabelText("Message"), "a".repeat(1700));
    expect(screen.getByText("1700 of 2000 characters")).toBeTruthy();
  });
});

describe("Handoff", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("opens an allowed route", () => {
    mockParams = { route: encodeURIComponent("/reports") };
    render(<HandoffScreen />);
    expect(screen.getByText("Continuing from web")).toBeTruthy();
    act(() => jest.advanceTimersByTime(1000));
    expect(mockRouter.replace).toHaveBeenCalledWith("/reports");
  });

  it.each([
    ["missing", {}],
    ["not allowed", { route: "//evil.example" }],
    ["malformed", { route: "%E0%A4%A" }],
  ])("says so and opens the dashboard when the route is %s", (_, params) => {
    mockParams = params as Record<string, string>;
    render(<HandoffScreen />);
    expect(screen.getByText("That link did not work")).toBeTruthy();
    expect(screen.queryByText("Continuing from web")).toBeNull();
    act(() => jest.advanceTimersByTime(1000));
    expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
  });

  it("does not navigate after it is closed", () => {
    render(<HandoffScreen />);
    screen.unmount();
    act(() => jest.advanceTimersByTime(1000));
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
