import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { EducationalTooltip } from "../EducationalTooltip";

it("returns focus to the help button when it closes", async () => {
  render(<EducationalTooltip title="Utilization" content="Balance over limit." />);
  const help = screen.getByRole("button", { name: "Help: Utilization" });
  await userEvent.click(help);
  expect(await screen.findByText("Balance over limit.")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Close tooltip" }));
  expect(screen.queryByText("Balance over limit.")).not.toBeInTheDocument();
  expect(help).toHaveFocus();
});
