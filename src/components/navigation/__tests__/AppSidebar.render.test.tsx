import { render, screen, fireEvent } from "@testing-library/react";

let mockPath = "/financial/budget";
let mockSignOuts = 0;

jest.mock("next/navigation", () => ({ usePathname: () => mockPath }));
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { email: "ada@example.com", user_metadata: { full_name: "Ada Lovelace" } },
    signOut: async () => {
      mockSignOuts += 1;
    },
  }),
}));
jest.mock("@/components/ui/ThemeToggle", () => ({
  ThemeToggle: () => <button type="button" aria-label="Toggle theme" />,
}));

import { AppSidebar } from "../AppSidebar";
import { PRIMARY_NAV } from "@/lib/navigation/primary-nav";

describe("AppSidebar", () => {
  beforeEach(() => {
    mockSignOuts = 0;
  });

  it("marks exactly one link as the current page (longest match)", () => {
    const hasBoth = PRIMARY_NAV.some(
      (g) =>
        g.items.some((i) => i.href === "/financial") &&
        g.items.some((i) => i.href === "/financial/budget"),
    );
    mockPath = "/financial/budget";
    render(<AppSidebar />);
    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    if (hasBoth) {
      expect(current[0]).toHaveAttribute("href", "/financial/budget");
    }
  });

  it("shows who is signed in, a settings link and a working sign-out", () => {
    render(<AppSidebar />);
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(mockSignOuts).toBe(1);
  });
});
