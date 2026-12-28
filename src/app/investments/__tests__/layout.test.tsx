import { render, screen } from "@testing-library/react";
import InvestmentsLayout from "../layout";

let mockPath = "/investments";
jest.mock("next/navigation", () => ({ usePathname: () => mockPath }));

function stubTabGeometry(tabLeft: number, tabWidth: number, barWidth: number) {
  jest
    .spyOn(HTMLElement.prototype, "offsetLeft", "get")
    .mockImplementation(function (this: HTMLElement) {
      return this.tagName === "A" ? tabLeft : 0;
    });
  jest
    .spyOn(HTMLElement.prototype, "offsetWidth", "get")
    .mockImplementation(() => tabWidth);
  jest
    .spyOn(HTMLElement.prototype, "clientWidth", "get")
    .mockImplementation(() => barWidth);
}

describe("InvestmentsLayout tabs", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["/investments", "Overview"],
    ["/investments/dividends", "Dividends"],
    ["/investments/holdings/add", "Holdings"],
  ])("marks only the current tab on %s", (path, label) => {
    mockPath = path;
    render(<InvestmentsLayout>content</InvestmentsLayout>);
    const current = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([label]);
  });

  it("centres an off-screen tab in the bar", () => {
    mockPath = "/investments/dividends";
    stubTabGeometry(700, 100, 360);
    render(<InvestmentsLayout>content</InvestmentsLayout>);
    // 700 - (360 - 100) / 2
    expect(screen.getByRole("navigation").scrollLeft).toBe(570);
  });
});
