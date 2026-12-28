import { render, screen } from "@testing-library/react";
import JourneyPage from "../page";

jest.mock("@/components/ai/GeminiGate", () => ({ WhenGeminiOn: () => null }));
jest.mock("@/components/ai/GeminiVisualStudio", () => ({
  __esModule: true,
  default: () => null,
}));

it("says there is no journey and shows no invented progress", () => {
  const { container } = render(<JourneyPage />);

  expect(screen.getByText("You have no journey yet")).toBeInTheDocument();
  expect(container).not.toHaveTextContent(/\d|debt-free/i);
  expect(screen.getByRole("link", { name: "Set a money goal" })).toHaveAttribute(
    "href",
    "/financial/goals",
  );
});
