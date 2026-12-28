import { ThemeProvider } from "@/contexts/ThemeContext";
import { render, screen, fireEvent } from "@testing-library/react";
import PricingPage from "../page";

// Mock next/navigation
jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    prefetch: jest.fn(),
  }),
  usePathname: () => "/pricing",
}));

describe("PricingPage", () => {
  it("should render the pricing page", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    expect(
      screen.getByText(/Simple, Transparent Pricing/i),
    ).toBeInTheDocument();
  });

  it("should display pricing tiers", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    // Updated to match new Fynvita tiers
    expect(screen.getAllByText("Free").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Standard").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Pro").length).toBeGreaterThan(0);
  });

  it("should display pricing information", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
    // Monthly prices: $29.99, $99.99, etc.
    expect(screen.getAllByText(/29\.99/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/99\.99/).length).toBeGreaterThan(0);
  });

  it("shows a monthly price that matches the yearly bill", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    expect(screen.getByText("$29.09")).toBeInTheDocument();
    expect(screen.getByText(/\$349\.08 billed annually/)).toBeInTheDocument();
  });

  it("should highlight the Pro tier as popular", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    // Pro carries the "Recommended" badge (no popularity claims before launch)
    const popularBadges = screen.getAllByText(/Recommended/i);
    expect(popularBadges.length).toBeGreaterThan(0);
  });

  it("should display features for each tier", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    // Check for features that exist in the current pricing page
    expect(screen.getAllByText(/Credit/i).length).toBeGreaterThan(0);
  });

  it("should have CTA links for tiers", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    // Look for links instead of buttons with specific text
    const links = screen.getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
  });

  it("makes the wide comparison table reachable by keyboard", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    fireEvent.click(
      screen.getByRole("button", { name: /detailed feature comparison/i }),
    );
    expect(
      screen.getByRole("region", { name: "Plan comparison" }),
    ).toHaveAttribute("tabindex", "0");
  });
});
