import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import CreditFactorsPage from "../page";

// Mock Next.js Link component
jest.mock("next/link", () => {
  const MockLink = ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => {
    return <a href={href}>{children}</a>;
  };
  MockLink.displayName = "MockLink";
  return MockLink;
});

// Mock fetch
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

// Helper to create mock response with clone method
const createMockResponse = (data: any) => ({
  ok: true,
  json: async () => data,
  clone: function () {
    return this;
  },
});

describe("CreditFactorsPage", () => {
  beforeEach(() => {
    mockFetch.mockClear();
  });

  it("renders loading state initially", () => {
    mockFetch.mockImplementation(() => new Promise(() => {}));

    render(<CreditFactorsPage />);

    expect(
      screen.getByRole("heading", { name: /credit factors/i }),
    ).toBeInTheDocument();
  });

  it("renders factors after successful fetch", async () => {
    const mockFactors = [
      {
        id: "payment_history",
        name: "Payment History",
        impact: "positive",
        category: "payment_history",
        status: "good",
        value: "98% on-time payments",
        description: "You have a strong payment history.",
        recommendation: "Continue making payments on time.",
        percentImpact: 35,
      },
      {
        id: "credit_utilization",
        name: "Credit Utilization",
        impact: "neutral",
        category: "credit_utilization",
        status: "fair",
        value: "32% utilization",
        description: "Your utilization is slightly above 30%.",
        recommendation: "Pay down balances.",
        percentImpact: 30,
      },
    ];

    mockFetch.mockResolvedValueOnce(
      createMockResponse({
        success: true,
        // The route nests both lists under `data`. A sibling key does not
        // survive the mobile client's envelope unwrap, so it moved inside.
        data: { factors: mockFactors, unavailable: [] },
      }),
    );

    render(<CreditFactorsPage />);

    await waitFor(() => {
      expect(screen.getByText("Payment History")).toBeInTheDocument();
      expect(screen.getByText("Credit Utilization")).toBeInTheDocument();
    });
  });

  it("expands factor details when clicked", async () => {
    // NOTE ON MOCKING IN THIS FILE. The `global.fetch = mockFetch` at the top
    // is overridden by MSW: server.listen() runs in a beforeAll, which fires
    // AFTER this module is evaluated, so MSW wins every time. Every
    // mockFetch.mockResolvedValueOnce fixture here was dead code answering
    // nothing. Overriding the handler is the pattern that actually works, and
    // it is what the error-state test below already does.
    const { server } = require("@/__tests__/mocks/server");
    const { rest } = require("msw");

    server.use(
      rest.get(
        "http://localhost/api/credit/factors",
        (req: any, res: any, ctx: any) =>
          res(
            ctx.json({
              success: true,
              data: {
                factors: [
                  {
                    id: "credit_age",
                    name: "Credit Age",
                    impact: "positive",
                    category: "credit_age",
                    status: "good",
                    value: "7 year average across your linked accounts",
                    description: "Your credit history length is good.",
                    recommendation: "Keep old accounts open.",
                    percentImpact: 15,
                  },
                ],
                unavailable: [],
              },
            }),
          ),
      ),
    );

    render(<CreditFactorsPage />);

    await waitFor(() => {
      expect(screen.getByText("Credit Age")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /credit age/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Your credit history length is good."),
      ).toBeInTheDocument();
      expect(screen.getByText("Keep old accounts open.")).toBeInTheDocument();
    });
  });

  it("handles error state", async () => {
    // Override MSW handler to return error for this test
    const { server } = require("@/__tests__/mocks/server");
    const { rest } = require("msw");

    server.use(
      rest.get(
        "http://localhost/api/credit/factors",
        (req: any, res: any, ctx: any) => {
          return res(
            ctx.status(500),
            ctx.json({ success: false, error: "Failed to fetch" }),
          );
        },
      ),
    );

    render(<CreditFactorsPage />);

    await waitFor(() => {
      expect(screen.getByText(/failed to fetch/i)).toBeInTheDocument();
    });
  });

  it("displays empty state when no factors", async () => {
    // Override MSW handler to return empty data for this test
    const { server } = require("@/__tests__/mocks/server");
    const { rest } = require("msw");

    server.use(
      rest.get(
        "http://localhost/api/credit/factors",
        (req: any, res: any, ctx: any) => {
          return res(ctx.json({ success: true, data: [] }));
        },
      ),
    );

    render(<CreditFactorsPage />);

    await waitFor(() => {
      expect(screen.getByText("No factor data available")).toBeInTheDocument();
    });
  });

  it("shows improvement alert for factors needing attention", async () => {
    // The two factors this route can actually compute are credit_age and
    // credit_mix; the previous fixture used payment_history and
    // credit_utilization, both of which it reports as uncomputable. Same
    // assertion, factors that can really arrive.
    const { server } = require("@/__tests__/mocks/server");
    const { rest } = require("msw");

    server.use(
      rest.get(
        "http://localhost/api/credit/factors",
        (req: any, res: any, ctx: any) =>
          res(
            ctx.json({
              success: true,
              data: {
                factors: [
                  {
                    id: "credit_age",
                    name: "Credit Age",
                    impact: "negative",
                    category: "credit_age",
                    status: "poor",
                    value: "0.6 year average across your linked accounts",
                    description: "Your accounts are new.",
                    percentImpact: 15,
                  },
                  {
                    id: "credit_mix",
                    name: "Credit Mix",
                    impact: "neutral",
                    category: "credit_mix",
                    status: "fair",
                    value: "1 of 3 account types",
                    description: "You have one account type.",
                    percentImpact: 10,
                  },
                ],
                unavailable: [],
              },
            }),
          ),
      ),
    );

    render(<CreditFactorsPage />);

    await waitFor(() => {
      expect(screen.getByText(/2 factors need attention/i)).toBeInTheDocument();
    });
  });

  it("shows no combined factor score and no made-up credit score", async () => {
    // The page once showed "742", "+15 pts" and a "Factor Score /100" to every
    // reader.
    render(<CreditFactorsPage />);

    await screen.findByRole("heading", { name: "What we can measure" });
    expect(screen.queryByText("742")).not.toBeInTheDocument();
    expect(screen.queryByText(/pts/i)).not.toBeInTheDocument();
    expect(screen.queryByText("/100")).not.toBeInTheDocument();
  });

  it("names the factors it cannot measure and says why", async () => {
    const { server } = require("@/__tests__/mocks/server");
    const { rest } = require("msw");
    server.use(
      rest.get(
        "http://localhost/api/credit/factors",
        (_req: unknown, res: any, ctx: any) =>
          res(
            ctx.json({
              success: true,
              data: {
                factors: [],
                unavailable: [
                  {
                    id: "payment_history",
                    name: "Payment History",
                    percentImpact: 35,
                    blockedBy: "No payment record is linked.",
                  },
                ],
              },
            }),
          ),
      ),
    );

    render(<CreditFactorsPage />);

    expect(
      await screen.findByRole("heading", { name: "Not yet available" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No payment record is linked/),
    ).toBeInTheDocument();
  });
});
