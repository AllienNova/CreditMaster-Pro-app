import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import RewardsPage from "../page";

jest.mock("@/components/gamification", () => ({
  GamifiedDashboard: () => <p>dashboard</p>,
}));

it("has one level-one heading above the dashboard", () => {
  render(<RewardsPage />);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByText("dashboard")).toBeInTheDocument();
});
