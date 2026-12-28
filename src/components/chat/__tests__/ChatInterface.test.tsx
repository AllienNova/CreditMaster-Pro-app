import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ChatInterface } from "../ChatInterface";

const mockGetUser = jest.fn();
const mockClient = { auth: { getUser: mockGetUser } };
jest.mock("@/lib/supabase/client", () => ({ createClient: () => mockClient }));

const session = {
  id: "s1",
  userId: "user-1",
  title: "Budget help",
  updatedAt: "2026-12-20T10:00:00Z",
  metadata: { messageCount: 1 },
};
const answer = {
  id: "m1",
  sessionId: "s1",
  role: "assistant",
  content: "Here is your answer.",
  timestamp: "2026-12-20T10:00:00Z",
  metadata: {
    suggestedActions: [{ label: "Analyze spending", action: "x" }],
    educationalContent: [{ title: "Budgets", summary: "A plan for money." }],
  },
};

type Answer = { ok: boolean; body?: unknown };
const originalFetch = global.fetch;
const mockFetch = jest.fn();
let answers: Record<string, Answer>;

beforeEach(() => {
  Element.prototype.scrollIntoView = jest.fn();
  mockGetUser.mockResolvedValue({
    data: { user: { id: "user-1" } },
    error: null,
  });
  answers = {
    "GET /api/chat/financial/sessions?limit=20": {
      ok: true,
      body: { sessions: [session] },
    },
    "GET /api/chat/financial/sessions/s1": { ok: true, body: { session } },
    "GET /api/chat/financial/sessions/s1/messages?limit=100": {
      ok: true,
      body: { messages: [answer] },
    },
    "POST /api/chat/financial/sessions": {
      ok: true,
      body: { session: { ...session, id: "s2", title: "", metadata: {} } },
    },
    "DELETE /api/chat/financial/sessions/s1": { ok: true },
    "POST /api/chat/financial": { ok: true, body: { message: "Noted." } },
  };
  mockFetch.mockImplementation(async (url: string, init: RequestInit) => {
    const { ok, body } = answers[`${init.method} ${url}`];
    return { ok, json: async () => body };
  });
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = originalFetch;
});

const openSession = async () => {
  fireEvent.click(
    await screen.findByRole("button", { name: /Budget help Dec/ }),
  );
  return screen.findByText("Here is your answer.");
};

it("names its controls and lets the keyboard scroll the conversation", async () => {
  render(<ChatInterface />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading chat");
  await openSession();

  expect(screen.getByRole("textbox", { name: "Message" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  expect(screen.getByRole("log", { name: "Conversation" })).toHaveAttribute(
    "tabindex",
    "0",
  );
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(
    screen.getByRole("heading", { level: 1, name: "Budget help" }),
  ).toBeInTheDocument();
  expect(screen.queryByTestId("logout-button")).not.toBeInTheDocument();
});

it("asks a signed-out person to sign in", async () => {
  mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
  render(<ChatInterface />);
  expect(await screen.findByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/auth/login",
  );
});

it("does not call a failed load an empty list", async () => {
  const url = "GET /api/chat/financial/sessions?limit=20";
  const good = answers[url];
  answers[url] = { ok: false };
  render(<ChatInterface />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "We could not load your chats.",
  );
  expect(screen.queryByText(/No chats yet/)).not.toBeInTheDocument();

  answers[url] = good;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Budget help")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("does not call unread messages an empty chat", async () => {
  const url = "GET /api/chat/financial/sessions/s1/messages?limit=100";
  const good = answers[url];
  answers[url] = { ok: false };
  render(<ChatInterface />);
  fireEvent.click(
    await screen.findByRole("button", { name: /Budget help Dec/ }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "We could not load the messages in this chat.",
  );
  expect(screen.queryByText(/No messages yet/)).not.toBeInTheDocument();

  answers[url] = good;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Here is your answer.")).toBeInTheDocument();
});

it("asks a suggested question when it is chosen", async () => {
  render(<ChatInterface />);
  await openSession();
  fireEvent.click(screen.getByRole("button", { name: "Analyze spending" }));
  expect(await screen.findByText("Noted.")).toBeInTheDocument();
  const post = mockFetch.mock.calls.find(
    ([url]) => url === "/api/chat/financial",
  );
  expect(JSON.parse(post?.[1].body)).toMatchObject({
    sessionId: "s1",
    message: "Analyze spending",
  });
});

it("sends and shows a question exactly as typed", async () => {
  const typed = "Is the S&P 500 < 5% <b>risky</b>?";
  render(<ChatInterface />);
  await openSession();
  fireEvent.change(screen.getByTestId("chat-input"), {
    target: { value: typed },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  expect(await screen.findByText("Noted.")).toBeInTheDocument();
  expect(screen.getByText(typed)).toBeInTheDocument();
  const post = mockFetch.mock.calls.find(
    ([url]) => url === "/api/chat/financial",
  );
  expect(JSON.parse(post?.[1].body).message).toBe(typed);
});

it.each([
  ["blank", "   ", "Message cannot be empty"],
  ["too long", "a".repeat(2001), "Message too long (max 2000 characters)"],
])("does not send a %s message", async (_case, label, problem) => {
  const url = "GET /api/chat/financial/sessions/s1/messages?limit=100";
  answers[url] = {
    ok: true,
    body: {
      messages: [
        { ...answer, metadata: { suggestedActions: [{ label, action: "x" }] } },
      ],
    },
  };
  render(<ChatInterface />);
  await openSession();
  fireEvent.click(screen.getByTestId("suggested-action"));
  expect(await screen.findByText(problem)).toBeInTheDocument();
  expect(
    mockFetch.mock.calls.some(([sent]) => sent === "/api/chat/financial"),
  ).toBe(false);
});

it("creates a chat and starts it empty", async () => {
  render(<ChatInterface />);
  fireEvent.click(await screen.findByTestId("new-session-button"));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByTestId("new-session-button"));
  fireEvent.change(screen.getByLabelText("Chat title (optional)"), {
    target: { value: "Plan" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  expect(
    await screen.findByText("No messages yet. Ask a question to begin."),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { level: 1, name: "Untitled chat" }),
  ).toBeInTheDocument();
});

it("deletes a chat only on the second press", async () => {
  render(<ChatInterface />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Delete Budget help" }),
  );
  expect(
    mockFetch.mock.calls.some(([, init]) => init.method === "DELETE"),
  ).toBe(false);
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm deleting Budget help" }),
    );
  });
  await waitFor(() =>
    expect(screen.getByText(/No chats yet/)).toBeInTheDocument(),
  );
});
