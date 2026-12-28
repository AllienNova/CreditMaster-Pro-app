import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("@/components/chat/ChatInterface", () => ({
  ChatInterface: () => <div>chat ready</div>,
}));

import ChatPage from "../page";

describe("Chat page", () => {
  it("announces that chat is loading, then shows it", async () => {
    render(<ChatPage />);
    expect(
      screen.getByRole("status", { name: "Loading chat" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("chat ready")).toBeInTheDocument();
  });
});
