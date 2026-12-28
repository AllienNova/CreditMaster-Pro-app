/**
 * Admin Pages Tests
 */

import React from "react";
import { render, screen, within } from "@testing-library/react";

// Mock next/navigation
jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    prefetch: jest.fn(),
  }),
  usePathname: () => "/admin",
  redirect: jest.fn(),
}));

describe("Admin Subscriptions Page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders subscriptions page", async () => {
    const SubscriptionsPage = require("../subscriptions/page").default;
    render(<SubscriptionsPage />);

    expect(
      screen.getByRole("heading", { name: "Subscriptions", level: 1 }),
    ).toBeInTheDocument();
  });
});

describe("Admin Health Page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders system health page", async () => {
    const HealthPage = require("../health/page").default;
    render(<HealthPage />);

    expect(screen.getByText(/System Health/i)).toBeInTheDocument();
  });
});

describe("Admin layout", () => {
  it("marks only the open section and leads back to the app", () => {
    const Layout = require("../layout").default;
    render(<Layout>page</Layout>);

    const nav = screen.getByRole("navigation", { name: "Admin" });
    const current = within(nav)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Dashboard"]);
    expect(screen.getByRole("link", { name: "Back to app" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
  });
});

describe("Retired admin pages", () => {
  it.each(["config", "features"])("sends /admin/%s to the settings page", (name) => {
    const { redirect } = require("next/navigation");
    const Page = require(`../${name}/page`).default;
    Page();
    expect(redirect).toHaveBeenCalledWith("/admin/settings");
  });
});

describe("Admin Settings Page", () => {
  it("says where settings are controlled and offers no control that does nothing", () => {
    const SettingsPage = require("../settings/page").default;
    render(<SettingsPage />);

    expect(screen.getByRole("heading", { name: "Settings", level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/no switch that closes the site/)).toBeInTheDocument();
    for (const role of ["button", "textbox", "spinbutton", "combobox", "switch"]) {
      expect(screen.queryByRole(role)).toBeNull();
    }
  });
});
