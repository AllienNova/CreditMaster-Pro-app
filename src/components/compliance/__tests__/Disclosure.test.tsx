import { render, screen } from "@testing-library/react";
import { Disclosure, withDisclosureLayout } from "../Disclosure";

describe("Disclosure", () => {
  it.each([
    ["investing", /Past performance does not guarantee future results/],
    ["trading", /Paper trading uses\s+simulated money/],
    ["advice", /not personalized\s+financial/],
    ["croa", /no one[\s\S]*has the right to\s+have accurate/],
  ] as const)("renders the %s notice as a labelled note", (variant, text) => {
    render(<Disclosure variant={variant} />);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent(text);
  });

  it("credit notice matches the Terms' self-service, not-a-CRO positioning", () => {
    render(<Disclosure variant="croa" />);
    expect(screen.getByRole("note")).toHaveTextContent(/not a credit\s+repair organization/);
    expect(screen.getByRole("link", { name: /Terms/ })).toHaveAttribute(
      "href",
      "/terms#not-credit-repair",
    );
  });

  it("layout helper renders children followed by the disclosure", () => {
    const Layout = withDisclosureLayout("trading");
    render(
      <Layout>
        <p>page body</p>
      </Layout>,
    );
    expect(screen.getByText("page body")).toBeInTheDocument();
    expect(screen.getByRole("note", { name: "Trading involves substantial risk" })).toBeInTheDocument();
  });
});
