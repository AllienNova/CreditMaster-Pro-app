import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import WhatIfConsole, { computeWhatIf } from "../WhatIfConsole";
import AreaExplorer from "../AreaExplorer";
import GeminiShowcase from "../GeminiShowcase";
import CompetitorComparison from "../CompetitorComparison";
import PricingSection from "../PricingSection";

jest.mock("next/link", () => {
  return function MockLink({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) {
    return <a href={href}>{children}</a>;
  };
});

describe("computeWhatIf", () => {
  it("changes nothing with no extra payment", () => {
    const r = computeWhatIf(0);
    expect(r.utilization).toBe(23);
    expect(r.balanceLeft).toBe(2310);
    expect(r.surplusLeft).toBe(1760);
  });

  it("warns when the payment eats into the emergency target", () => {
    const r = computeWhatIf(1000);
    expect(r.surplusLeft).toBe(760);
    expect(r.note).toMatch(/below your \$900 emergency target/);
  });

  it("never reports utilization below zero", () => {
    expect(computeWhatIf(1500).utilization).toBeGreaterThanOrEqual(0);
  });
});

describe("WhatIfConsole", () => {
  it("labels itself as a sample and updates when the slider moves", () => {
    render(<WhatIfConsole />);
    expect(screen.getByText(/sample account/i)).toBeInTheDocument();
    const slider = screen.getByLabelText(/extra payment this month/i);
    fireEvent.change(slider, { target: { value: "0" } });
    expect(screen.getByText(/drag the slider/i)).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: "1200" } });
    expect(screen.getByText(/emergency target\. I'd stop/i)).toBeInTheDocument();
  });

  it("never puts a number on a credit score", () => {
    render(<WhatIfConsole />);
    expect(screen.getByText("Card balance")).toBeInTheDocument();
    expect(screen.queryByText(/^\+\d+/)).not.toBeInTheDocument();
    expect(screen.queryByText(/score, next report/i)).not.toBeInTheDocument();
  });
});

describe("AreaExplorer", () => {
  it("switches areas from the map and from connections", () => {
    render(<AreaExplorer />);
    expect(screen.getByRole("heading", { name: "Credit" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Investing:/ }));
    expect(screen.getByRole("heading", { name: "Investing" })).toBeInTheDocument();
    expect(screen.queryByText(/live trades|brokerage partner/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Sales create gains/ }));
    expect(screen.getByRole("heading", { name: "Taxes" })).toBeInTheDocument();
  });
});

describe("GeminiShowcase", () => {
  it("switches across Live Voice, Document Scan, and Grounded Research", () => {
    render(<GeminiShowcase />);
    expect(screen.getByText(/Talk through trade-offs hands-free/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Document Scan & Triage/i }));
    expect(screen.getByText(/FCRA Dispute Signal/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Grounded Research/i }));
    expect(screen.getByText(/PSLF recertification/i)).toBeInTheDocument();
  });
});

describe("CompetitorComparison", () => {
  it("renders unified capabilities vs single-purpose apps", () => {
    render(<CompetitorComparison />);
    expect(screen.getByText(/Fynvita/i)).toBeInTheDocument();
    expect(screen.getByText(/Credit-Only Apps/i)).toBeInTheDocument();
    expect(screen.queryByText(/3-bureau|live brokerage|member dashboards/i)).not.toBeInTheDocument();
    // Voice and document tools are switched off, so they are not claimed here.
    expect(screen.queryByText(/voice coach|document scan/i)).not.toBeInTheDocument();
  });
});

describe("PricingSection", () => {
  it("toggles between Individual and Family plans", () => {
    render(<PricingSection />);
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("Pro")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Family Plans/i }));
    expect(screen.getByText("Family Duo")).toBeInTheDocument();
    expect(screen.getByText("Family Plus")).toBeInTheDocument();
  });
});
