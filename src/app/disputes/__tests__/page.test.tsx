import { render, screen } from "@testing-library/react";
import DisputesPage from "../page";

jest.mock("@/components/disputes/DisputeStats", () => ({
  __esModule: true,
  default: () => <h3>Total</h3>,
}));
jest.mock("@/components/disputes/DisputeList", () => ({
  __esModule: true,
  default: () => <h3>A dispute</h3>,
}));

it("puts an h2 between the page title and each h3 block", () => {
  render(<DisputesPage />);
  expect(
    screen.getAllByRole("heading").map((h) => `${h.tagName} ${h.textContent}`),
  ).toEqual([
    "H1 Credit disputes",
    "H2 Dispute summary",
    "H3 Total",
    "H2 Your disputes",
    "H3 A dispute",
  ]);
});
