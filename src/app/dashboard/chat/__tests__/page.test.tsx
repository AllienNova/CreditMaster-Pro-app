/**
 * AI chat — response-envelope regression coverage.
 *
 * `/api/ai/chat` answers `{ success, data: { content, model, usage } }`. This
 * page read `data.response`, a key the route has never returned, so `content`
 * fell through to "I apologize, but I couldn't process your request" on EVERY
 * successful reply. The assistant had never once shown what it actually said,
 * and the credit for the call was deducted server-side before the answer was
 * discarded — so the failure cost the user money and looked like a model
 * problem.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import AIChatPage from "../page";

const CHAT = "http://localhost/api/ai/chat";
const APOLOGY = /couldn't process your request/i;

function respondWith(body: unknown, status = 200) {
  server.use(
    rest.post(CHAT, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json(body as Record<string, unknown>))
    )
  );
}

async function ask(question: string) {
  const user = userEvent.setup();
  const input = screen.getByPlaceholderText(/ask me anything about credit repair/i);
  await user.type(input, question);
  await user.keyboard("{Enter}");
}

describe("AI chat page", () => {
  // jsdom has no layout, so it does not implement scrollIntoView; the page
  // calls it on every message. An environment gap, not a product one.
  beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
  });

  afterEach(cleanup);

  it("renders the assistant's answer from the `data.content` envelope", async () => {
    respondWith({
      success: true,
      data: {
        content: "Pay the collection down before disputing it.",
        model: "gpt-x",
        usage: {},
      },
    });

    render(<AIChatPage />);
    await ask("What should I do first?");

    expect(
      await screen.findByText("Pay the collection down before disputing it.")
    ).toBeInTheDocument();
    expect(screen.queryByText(APOLOGY)).not.toBeInTheDocument();
  });

  it("apologises only when the answer is genuinely absent", async () => {
    respondWith({ success: true, data: { content: null } });

    render(<AIChatPage />);
    await ask("Hello?");

    expect(await screen.findByText(APOLOGY)).toBeInTheDocument();
  });

  it("apologises when the request fails", async () => {
    respondWith({ success: false, error: "upstream down" }, 500);

    render(<AIChatPage />);
    await ask("Hello?");

    await waitFor(() => expect(screen.getByText(APOLOGY)).toBeInTheDocument());
  });

  it("does not read the envelope's own keys as the answer", async () => {
    // The old read would have found nothing here either, but this pins the
    // distinction: `success` and `message` are envelope furniture, not content.
    respondWith({
      success: true,
      message: "OK",
      data: { content: "The real answer." },
    });

    render(<AIChatPage />);
    await ask("Which is it?");

    expect(await screen.findByText("The real answer.")).toBeInTheDocument();
    expect(screen.queryByText("OK")).not.toBeInTheDocument();
  });
});
