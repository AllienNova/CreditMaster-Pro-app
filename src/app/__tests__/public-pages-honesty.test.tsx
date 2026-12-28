/**
 * Public pages may only describe what the product does today. Credit bureau
 * access, dispute submission and real trades are switched off, and there are
 * no customers to count yet.
 */
import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ThemeProvider } from "@/contexts/ThemeContext";
import AboutPage from "../about/page";
import FeaturesPage from "../features/page";
import CreditPage from "../credit/page";
import FinancialHubPage from "../financial-hub/page";
import InvestPage from "../invest/page";
import LoansPage from "../loans/page";
import PricingPage from "../pricing/page";
import { FAQS } from "../help/faqs";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/",
}));

const PAGES = [
  ["about", AboutPage],
  ["features", FeaturesPage],
  ["credit", CreditPage],
  ["financial-hub", FinancialHubPage],
  ["invest", InvestPage],
  ["loans", LoansPage],
] as const;

const UNSUPPORTED = [
  /three[- ]bureau/i,
  /dark[- ]web/i,
  /credit monitoring/i,
  /live (brokerage )?trading/i,
  /fractional shares/i,
  /million people/i,
  /most trusted/i,
  /San Francisco/i,
  /DeepSeek|Gemini|GPT/,
];

describe.each(PAGES)("%s page", (_name, Page) => {
  it("has one h1, one main and no skipped heading level", () => {
    render(<Page />, { wrapper: ThemeProvider });
    const main = screen.getByRole("main");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const levels = within(main)
      .getAllByRole("heading")
      .map((heading) => Number(heading.tagName[1]));
    levels.reduce((previous, level) => {
      expect(level).toBeLessThanOrEqual(previous + 1);
      return level;
    }, 0);
  });

  it.each(UNSUPPORTED)("does not claim %s", (claim) => {
    render(<Page />, { wrapper: ThemeProvider });
    expect(screen.getByRole("main")).not.toHaveTextContent(claim);
  });
});

it("says on the features page what is not available", () => {
  render(<FeaturesPage />, { wrapper: ThemeProvider });
  expect(screen.getByText(/cannot place real trades/)).toBeInTheDocument();
  expect(screen.getByText(/It does not send disputes/)).toBeInTheDocument();
});

describe("pricing page answers", () => {
  it("does not say reports are pulled or real trades are placed", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    const included = screen
      .getByRole("heading", { name: "Tools on every plan" })
      .closest("section") as HTMLElement;
    const faq = screen
      .getByRole("heading", { name: "Common questions" })
      .closest("section") as HTMLElement;
    for (const claim of UNSUPPORTED) {
      expect(included).not.toHaveTextContent(claim);
      expect(faq).not.toHaveTextContent(claim);
    }
    expect(faq).toHaveTextContent(/cannot pull a report or score/i);
  });

  it("puts the plan names under a heading of their own", () => {
    render(<PricingPage />, { wrapper: ThemeProvider });
    expect(
      screen.getByRole("heading", { level: 2, name: "Plans" }),
    ).toBeInTheDocument();
  });
});

describe("help answers", () => {
  it.each(FAQS.map((faq) => [faq.question, faq.answer]))(
    "%s",
    (question, answer) => {
      const text = `${question} ${answer}`;
      expect(text).not.toMatch(/3-5 disputes|optimal results/);
      expect(text).not.toMatch(/reads your reports|connect Experian/);
      expect(text).not.toMatch(/—/);
    },
  );
});
