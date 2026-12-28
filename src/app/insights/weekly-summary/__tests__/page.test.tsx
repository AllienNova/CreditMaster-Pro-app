import { render, screen } from "@testing-library/react";
import WeeklySummaryPage from "../page";

jest.mock("@/components/ai/GeminiGate", () => ({ WhenGeminiOn: () => null }));
jest.mock("@/components/ai/GeminiPodcastStudio", () => ({
  __esModule: true,
  default: () => null,
}));

it("says summaries are not available and shows no figure as the reader's", () => {
  const { container } = render(<WeeklySummaryPage />);

  expect(
    screen.getByText("Weekly summaries are not available yet"),
  ).toBeInTheDocument();
  expect(container).not.toHaveTextContent(/\d/);
  expect(
    screen.getByRole("link", { name: "See your spending" }),
  ).toHaveAttribute("href", "/financial/spending");
});
