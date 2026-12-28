import { render, screen } from "@testing-library/react";
import UploadCreditReportPage from "../page";

it("offers no upload and returns no score, because nothing reads a report", () => {
  const { container } = render(<UploadCreditReportPage />);

  expect(
    screen.getByText("Report upload is not available yet"),
  ).toBeInTheDocument();
  expect(container.querySelector("input")).toBeNull();
  expect(container).not.toHaveTextContent(/678|\d{3}/);
});
