import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ChatInput } from "../ChatInput";

const type = (value: string) =>
  fireEvent.change(screen.getByLabelText("Message"), { target: { value } });

describe("ChatInput", () => {
  it("sends on Enter, keeps a new line on Shift+Enter, then empties", () => {
    const onSendMessage = jest.fn();
    render(<ChatInput onSendMessage={onSendMessage} />);
    const box = screen.getByLabelText("Message");
    type("hello");
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(onSendMessage).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSendMessage).toHaveBeenCalledWith("hello");
    expect(box).toHaveValue("");
  });

  it("warns near the limit, marks it, and takes no more", () => {
    render(<ChatInput onSendMessage={jest.fn()} />);
    type("a".repeat(1700));
    expect(screen.getByTestId("char-counter")).toHaveClass("text-yellow-800");
    type("a".repeat(2000));
    expect(screen.getByTestId("char-counter-error")).toHaveTextContent("2000/2000");
    expect(screen.getByLabelText("Message")).toHaveClass("border-red-500");
    type("a".repeat(2001));
    expect(screen.getByLabelText("Message")).toHaveValue("a".repeat(2000));
  });

  it("cannot send while disabled or empty", () => {
    const { rerender } = render(<ChatInput onSendMessage={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    type("hello");
    expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
    rerender(<ChatInput onSendMessage={jest.fn()} disabled />);
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    expect(screen.getByLabelText("Message")).toBeDisabled();
  });
});
