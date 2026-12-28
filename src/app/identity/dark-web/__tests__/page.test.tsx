import { render, screen } from "@testing-library/react";
import DarkWebMonitoringPage from "../page";

it("claims no scan and lists no breach", () => {
  const { container } = render(<DarkWebMonitoringPage />);

  expect(
    screen.getByText("Dark web monitoring is not active"),
  ).toBeInTheDocument();
  expect(container).not.toHaveTextContent(/\d|continuous|last scan/i);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
});
