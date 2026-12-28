import { fireEvent, render, screen } from "@testing-library/react";
import { redirect, usePathname } from "next/navigation";
import RetiredFaqPage from "../faq/page";
import RetiredGuidesPage from "../guides/page";
import { FAQS } from "../faqs";
import HelpLayout from "../layout";
import HelpCenterPage from "../page";

jest.mock("next/navigation", () => ({ redirect: jest.fn(), usePathname: jest.fn() }));

describe("Help", () => {
  it("lists every real answer and no invented popularity figures", () => {
    const { container } = render(<HelpCenterPage />);
    for (const faq of FAQS) expect(screen.getByText(faq.question)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bviews\b|min watch|\d+ articles|24\/7/);
  });

  it("narrows to the answers that contain every word", () => {
    render(<HelpCenterPage />);
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "cancel SUBSCRIPTION" } });
    expect(screen.getByText("Can I cancel my subscription anytime?")).toBeInTheDocument();
    expect(screen.queryByText("What is Fynvita?")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/\d+ answers found/);
  });

  it("offers contact when nothing matches", () => {
    render(<HelpCenterPage />);
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "zzzz" } });
    expect(screen.getByRole("link", { name: "Ask us directly" })).toHaveAttribute("href", "/help/contact");
  });

  it("marks the current help page", () => {
    jest.mocked(usePathname).mockReturnValue("/help/contact");
    render(<HelpLayout>content</HelpLayout>);
    expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Common questions" })).not.toHaveAttribute("aria-current");
  });

  it("sends the retired FAQ and guides addresses to help", () => {
    RetiredFaqPage();
    RetiredGuidesPage();
    expect(jest.mocked(redirect).mock.calls).toEqual([["/help"], ["/help"]]);
  });
});
