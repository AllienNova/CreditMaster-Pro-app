import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AIChat from "../AIChat";

const scrollIntoView = jest.fn();
const CHAT = "http://localhost/api/ai/chat";

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
});

function ask(question: string) {
  fireEvent.change(screen.getByLabelText("Your message"), { target: { value: question } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

describe("AIChat", () => {
  it("does not scroll the page before anything is said", () => {
    render(<AIChat />);
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("shows the question, then the answer, and can be cleared", async () => {
    server.use(
      rest.post(CHAT, (_req, res, ctx) =>
        res(ctx.json({ success: true, data: { content: "Pay on time." } })),
      ),
    );
    render(<AIChat />);
    ask("What helps my score?");
    expect(screen.getByRole("status")).toHaveAccessibleName("Waiting for an answer");
    expect(await screen.findByText("Pay on time.")).toBeInTheDocument();
    expect(screen.getByText("What helps my score?")).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("Pay on time.")).not.toBeInTheDocument();
  });

  it("announces a failure and gives the question back", async () => {
    server.use(
      rest.post(CHAT, (_req, res, ctx) =>
        res(ctx.status(503), ctx.json({ success: false, error: "Chat is unavailable" })),
      ),
    );
    render(<AIChat />);
    ask("What helps my score?");
    expect(await screen.findByRole("alert")).toHaveTextContent("Chat is unavailable");
    expect(screen.getByLabelText("Your message")).toHaveValue("What helps my score?");
  });
});
