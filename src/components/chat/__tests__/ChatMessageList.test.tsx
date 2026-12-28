import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import { MessageRole } from "@/lib/ai/types/financial-chat.types";
import { ChatMessageList } from "../ChatMessageList";

const base = { sessionId: "s1", timestamp: new Date("2026-12-20T10:00:00Z") };

it("tells an empty chat from no chat being open", () => {
  const props = {
    messages: [],
    isLoading: false,
    messagesEndRef: createRef<HTMLDivElement>(),
  };
  const { rerender } = render(<ChatMessageList {...props} />);
  expect(screen.getByText(/No messages yet/)).toBeInTheDocument();
  rerender(<ChatMessageList {...props} hasSession={false} />);
  expect(
    screen.getByText("Choose a chat to read its messages."),
  ).toBeInTheDocument();
});

it("disables suggestions that nothing would answer, and announces loading", () => {
  render(
    <ChatMessageList
      messages={[
        { ...base, id: "1", role: MessageRole.USER, content: "Hi" },
        { ...base, id: "2", role: MessageRole.SYSTEM, content: "Notice" },
        {
          ...base,
          id: "3",
          role: MessageRole.ASSISTANT,
          content: "Hello",
          metadata: { suggestedActions: [{ label: "Budget", action: "b" }] },
        },
      ]}
      isLoading
      messagesEndRef={createRef<HTMLDivElement>()}
    />,
  );
  expect(screen.getByRole("button", { name: "Budget" })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("Loading");
  expect(screen.getByTestId("system-message")).toHaveTextContent("Notice");
});
