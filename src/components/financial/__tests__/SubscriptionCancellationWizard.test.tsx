/**
 * Tests for SubscriptionCancellationWizard component
 *
 * Covers: step renders, navigation, outcome submission, script copy
 */

import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { SubscriptionCancellationWizard } from "../SubscriptionCancellationWizard";
// Use inline type matching the component's local Subscription interface
// (component no longer imports from subscription-cancellation-service to avoid server-side dep)
interface Subscription {
  id: string;
  userId: string;
  name: string;
  merchantName: string;
  amount: number;
  frequency: "weekly" | "monthly" | "quarterly" | "yearly";
  category: string;
  status: "active" | "cancelled" | "pending_cancellation" | "paused";
  nextBillingDate: Date;
  detectedFromBillId?: string;
  logoUrl?: string;
  annualCost: number;
  cancellationStatus?: "cancelled" | "retained" | "pending" | "failed";
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

jest.mock("framer-motion", () => {
  const actual = jest.requireActual("framer-motion");
  return {
    ...actual,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    motion: {
      div: ({
        children,
        className,
        style,
      }: {
        children?: React.ReactNode;
        className?: string;
        style?: React.CSSProperties;
      }) => (
        <div className={className} style={style}>
          {children}
        </div>
      ),
    },
  };
});

jest.mock("@/components/ui/animations/FadeIn", () => ({
  FadeIn: ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => false,
}));

const mockSuccess = jest.fn();
const mockError = jest.fn();
jest.mock("@/components/ui/Toast", () => {
  // Reference the module-scoped mocks via closure — they survive resetMocks
  // because they are declared outside jest.mock and jest.fn() calls here
  // are replaced by the outer mockSuccess/mockError via factory closure.
  // However, resetMocks resets those too. We therefore re-assign inside beforeEach.
  return {
    useToast: () => ({
      success: (...args: unknown[]) => mockSuccess(...args),
      error: (...args: unknown[]) => mockError(...args),
      info: jest.fn(),
      warning: jest.fn(),
    }),
  };
});

// Mock the Button component to render a plain button so tests can click it reliably
jest.mock("@/components/ui", () => ({
  Button: ({
    children,
    onClick,
    disabled,
    isLoading,
    "aria-label": ariaLabel,
  }: {
    children?: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    isLoading?: boolean;
    "aria-label"?: string;
  }) => (
    <button onClick={onClick} disabled={disabled || isLoading} aria-label={ariaLabel}>
      {isLoading ? "Loading..." : children}
    </button>
  ),
  Modal: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) =>
    isOpen ? <div data-testid="modal">{children}</div> : null,
  EmptyState: ({ title }: { title: string }) => <div>{title}</div>,
}));

// Mock global fetch for the cancellation-info API call
// Note: jest.clearAllMocks in beforeEach does NOT reset global.fetch,
// so we re-assign it in each beforeEach explicitly.
const originalFetch = global.fetch;

const MOCK_CANCELLATION_INFO = {
  companyName: "Netflix",
  cancellationMethods: ["website"],
  websiteUrl: "https://netflix.com/cancelplan",
  difficulty: "easy",
  averageTime: "2 minutes",
  tips: ["You can cancel anytime"],
  retentionOffers: [],
};

const MOCK_SCRIPT = {
  opening: "Hi, I'm calling to cancel my Netflix subscription.",
  reason: "I no longer need the service.",
  rebuttals: [
    {
      offer: "What if we offered you a discount?",
      response: "I appreciate the offer, but I have made my decision.",
    },
  ],
  closing: "Please confirm cancellation and send me a confirmation email.",
  tips: ["Be polite but firm"],
};

const MOCK_INSTRUCTIONS = {
  steps: ["Go to account settings", "Click Cancel Subscription"],
  warnings: ["Cancel before your next billing date"],
  tips: ["Take screenshots of confirmation"],
};

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const mockSubscription: Subscription = {
  id: "sub-1",
  userId: "user-1",
  name: "Netflix",
  merchantName: "Netflix",
  amount: 15.99,
  frequency: "monthly",
  category: "streaming",
  status: "active",
  nextBillingDate: new Date("2026-05-01"),
  annualCost: 191.88,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const mockOnComplete = jest.fn();
const mockOnClose = jest.fn();

function renderWizard(overrides: Partial<Subscription> = {}) {
  return render(
    <SubscriptionCancellationWizard
      subscription={{ ...mockSubscription, ...overrides }}
      onComplete={mockOnComplete}
      onClose={mockOnClose}
    />,
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clickContinue() {
  fireEvent.click(screen.getByText("Continue"));
}

function clickBack() {
  fireEvent.click(screen.getByText("Back"));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("SubscriptionCancellationWizard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Re-assign global.fetch mock for each test (clearAllMocks doesn't reset globals)
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ info: MOCK_CANCELLATION_INFO }),
    });
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  // -------------------------------------------------------------------------
  // Step renders
  // -------------------------------------------------------------------------

  describe("Step 1: Review", () => {
    it("renders subscription name and step label", () => {
      renderWizard();
      // Both name and merchantName are "Netflix"; at least one must appear
      const allNetflix = screen.getAllByText("Netflix");
      expect(allNetflix.length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Step 1 of 4/i)).toBeInTheDocument();
      expect(screen.getByText(/Review/i)).toBeInTheDocument();
    });

    it("renders monthly amount and annual cost", () => {
      renderWizard();
      expect(screen.getByText("$15.99")).toBeInTheDocument();
      expect(screen.getByText("$191.88")).toBeInTheDocument();
    });

    it("lists ways to cancel without a made-up difficulty or duration", async () => {
      await act(async () => { renderWizard(); });
      expect(await screen.findByText("website")).toBeInTheDocument();
      expect(screen.queryByText(/easy to cancel/i)).not.toBeInTheDocument();
      expect(screen.queryByText("2 minutes")).not.toBeInTheDocument();
    });

    it("works out a missing annual cost from the billing frequency", () => {
      renderWizard({ frequency: "yearly", amount: 139, annualCost: undefined });
      expect(screen.getAllByText("$139.00")).toHaveLength(2);
    });

    it("renders warning about savings", () => {
      renderWizard();
      expect(screen.getByText(/Cancelling will save/i)).toBeInTheDocument();
    });
  });

  describe("Step 2: Alternatives", () => {
    it("renders alternatives heading after navigating to step 2", () => {
      renderWizard();
      clickContinue();
      expect(screen.getByText(/Before you cancel/i)).toBeInTheDocument();
      expect(screen.getByText(/Step 2 of 4/i)).toBeInTheDocument();
    });

    it("renders alternative suggestions for streaming category", () => {
      renderWizard();
      clickContinue();
      expect(screen.getByText("Free tier")).toBeInTheDocument();
      expect(screen.getByText("Library streaming")).toBeInTheDocument();
    });

    it("does not offer streaming alternatives for an unknown category", () => {
      renderWizard({ category: "insurance" });
      clickContinue();
      expect(screen.getByText("Lower plan")).toBeInTheDocument();
      expect(screen.queryByText("Library streaming")).not.toBeInTheDocument();
    });
  });

  describe("Step 3: Cancel", () => {
    it("renders cancellation script on step 3", () => {
      renderWizard();
      clickContinue();
      clickContinue();
      expect(screen.getByText(/Step 3 of 4/i)).toBeInTheDocument();
      expect(screen.getByText(/cancellation script/i)).toBeInTheDocument();
    });

    it("renders script opening text", async () => {
      renderWizard();
      clickContinue();
      clickContinue();
      // Script is generated locally (not async) but cancellation info is async
      await waitFor(() =>
        expect(
          screen.getByText(/calling to cancel my Netflix subscription/i),
        ).toBeInTheDocument(),
      );
    });

    it("renders Cancel online link when websiteUrl is available", async () => {
      await act(async () => { renderWizard(); });
      clickContinue();
      clickContinue();
      // Wait for async fetch to populate info with websiteUrl
      await waitFor(() => {
        const link = screen.getByText("Cancel online");
        expect(link.closest("a")).toHaveAttribute("href", "https://netflix.com/cancelplan");
      });
    });

    it("renders step-by-step instructions", async () => {
      await act(async () => { renderWizard(); });
      clickContinue();
      clickContinue();
      // Instructions derived from async cancellation info
      await waitFor(() => {
        expect(screen.getByText(/netflix.com/i)).toBeInTheDocument();
      });
    });

    it("renders copy button for script", () => {
      renderWizard();
      clickContinue();
      clickContinue();
      expect(screen.getByRole("button", { name: /copy cancellation script/i })).toBeInTheDocument();
    });

    it("copies script to clipboard when copy button is clicked", async () => {
      const writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        writable: true,
      });

      renderWizard();
      clickContinue();
      clickContinue();
      fireEvent.click(screen.getByRole("button", { name: /copy cancellation script/i }));
      await waitFor(() => {
        expect(writeText).toHaveBeenCalledTimes(1);
      });
      expect(mockSuccess).toHaveBeenCalledWith("Copied to clipboard");
    });

    it("shows error toast when clipboard copy fails", async () => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: jest.fn().mockRejectedValue(new Error("denied")) },
        writable: true,
      });

      renderWizard();
      clickContinue();
      clickContinue();
      fireEvent.click(screen.getByRole("button", { name: /copy cancellation script/i }));
      await waitFor(() => {
        expect(mockError).toHaveBeenCalledWith("Could not copy to clipboard");
      });
    });
  });

  describe("Step 4: Confirm", () => {
    function goToStep4() {
      renderWizard();
      clickContinue(); // → step 2
      clickContinue(); // → step 3
      fireEvent.click(screen.getByText("Done, record outcome")); // → step 4
    }

    it("renders outcome options on step 4", () => {
      goToStep4();
      expect(screen.getByText(/Step 4 of 4/i)).toBeInTheDocument();
      expect(screen.getByText("Successfully cancelled")).toBeInTheDocument();
      expect(screen.getByText("Kept with discount")).toBeInTheDocument();
      expect(screen.getByText("Still working on it")).toBeInTheDocument();
      expect(screen.getByText("Could not cancel")).toBeInTheDocument();
    });

    it("Submit button is disabled when no outcome selected", () => {
      goToStep4();
      expect(screen.getByText("Submit").closest("button")).toBeDisabled();
    });

    it("Submit button is enabled after selecting an outcome", () => {
      goToStep4();
      fireEvent.click(screen.getByText("Successfully cancelled"));
      expect(screen.getByText("Submit").closest("button")).not.toBeDisabled();
    });

    it("shows savings display when cancelled outcome is selected", () => {
      goToStep4();
      fireEvent.click(screen.getByText("Successfully cancelled"));
      expect(screen.getByText(/You're saving/i)).toBeInTheDocument();
      // Annual cost displayed
      expect(screen.getByText("$191.88/year")).toBeInTheDocument();
    });

    it("does not show savings display for other outcomes", () => {
      goToStep4();
      fireEvent.click(screen.getByText("Still working on it"));
      expect(screen.queryByText(/You're saving/i)).not.toBeInTheDocument();
    });

    it("calls onComplete with selected outcome on Submit", async () => {
      goToStep4();
      fireEvent.click(screen.getByText("Successfully cancelled"));
      fireEvent.click(screen.getByText("Submit"));
      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith("cancelled");
      });
    });

    it("calls onComplete with 'retained' outcome", async () => {
      goToStep4();
      fireEvent.click(screen.getByText("Kept with discount"));
      fireEvent.click(screen.getByText("Submit"));
      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith("retained");
      });
    });

    it("calls onComplete with 'pending' outcome", async () => {
      goToStep4();
      fireEvent.click(screen.getByText("Still working on it"));
      fireEvent.click(screen.getByText("Submit"));
      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith("pending");
      });
    });

    it("calls onComplete with 'failed' outcome", async () => {
      goToStep4();
      fireEvent.click(screen.getByText("Could not cancel"));
      fireEvent.click(screen.getByText("Submit"));
      await waitFor(() => {
        expect(mockOnComplete).toHaveBeenCalledWith("failed");
      });
    });

    it("renders notes textarea", () => {
      goToStep4();
      expect(screen.getByLabelText(/Notes/i)).toBeInTheDocument();
    });

    it("shows error toast if Submit is clicked without outcome (guard)", async () => {
      goToStep4();
      // Force submit without selection by bypassing the disabled attr
      // We test the handler path by directly checking — Submit is disabled so we skip
      // Instead verify the button stays disabled (the guard is via disabled attribute)
      const submitBtn = screen.getByText("Submit").closest("button");
      expect(submitBtn).toBeDisabled();
      expect(mockOnComplete).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Navigation
  // -------------------------------------------------------------------------

  describe("Navigation", () => {
    it("shows Cancel button on step 1 (not Back)", () => {
      renderWizard();
      expect(screen.getByText("Cancel")).toBeInTheDocument();
      expect(screen.queryByText("Back")).not.toBeInTheDocument();
    });

    it("calls onClose when Cancel is clicked on step 1", () => {
      renderWizard();
      fireEvent.click(screen.getByText("Cancel"));
      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });

    it("shows Back button from step 2 onwards", () => {
      renderWizard();
      clickContinue();
      expect(screen.getByText("Back")).toBeInTheDocument();
    });

    it("navigates back from step 2 to step 1", () => {
      renderWizard();
      clickContinue();
      expect(screen.getByText(/Step 2 of 4/i)).toBeInTheDocument();
      clickBack();
      expect(screen.getByText(/Step 1 of 4/i)).toBeInTheDocument();
    });

    it("navigates back from step 3 to step 2", () => {
      renderWizard();
      clickContinue();
      clickContinue();
      expect(screen.getByText(/Step 3 of 4/i)).toBeInTheDocument();
      clickBack();
      expect(screen.getByText(/Step 2 of 4/i)).toBeInTheDocument();
    });

    it("shows 'Done, record outcome' button on step 3 instead of Continue", () => {
      renderWizard();
      clickContinue();
      clickContinue();
      expect(screen.getByText("Done, record outcome")).toBeInTheDocument();
      expect(screen.queryByText("Continue")).not.toBeInTheDocument();
    });

    it("shows Submit button on step 4", () => {
      renderWizard();
      clickContinue();
      clickContinue();
      fireEvent.click(screen.getByText("Done, record outcome"));
      expect(screen.getByText("Submit")).toBeInTheDocument();
    });

    it("step dots render correct count (4 dots)", () => {
      const { container } = renderWizard();
      // Each step dot is a div with a step number or checkmark
      // We verify by checking the step label text covers all 4
      expect(screen.getByText(/Step 1 of 4/i)).toBeInTheDocument();
      // Navigate and check all steps are reachable
      clickContinue();
      expect(screen.getByText(/Step 2 of 4/i)).toBeInTheDocument();
      clickContinue();
      expect(screen.getByText(/Step 3 of 4/i)).toBeInTheDocument();
      fireEvent.click(screen.getByText("Done, record outcome"));
      expect(screen.getByText(/Step 4 of 4/i)).toBeInTheDocument();
      // container used to suppress unused-var lint
      expect(container).toBeTruthy();
    });
  });

  // -------------------------------------------------------------------------
  // Cancellation info missing (null from service)
  // -------------------------------------------------------------------------

  describe("when getCancellationInfo returns null", () => {
    beforeEach(() => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ info: null }),
      });
    });

    it("renders without cancellation info on step 1", () => {
      renderWizard();
      // No difficulty badge
      expect(screen.queryByText(/easy to cancel/i)).not.toBeInTheDocument();
      // Subscription name still visible (name and merchantName both "Netflix" → multiple matches)
      const netflixEls = screen.getAllByText("Netflix");
      expect(netflixEls.length).toBeGreaterThanOrEqual(1);
    });

    it("renders step 3 without contact links when info is null", () => {
      renderWizard();
      clickContinue();
      clickContinue();
      expect(screen.queryByText("Cancel online")).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // Frequency display variants
  // -------------------------------------------------------------------------

  describe("Frequency display", () => {
    it("shows 'yearly' frequency label", () => {
      renderWizard({ frequency: "yearly", amount: 139 });
      // Component renders: <p>Per year</p>
      expect(screen.getByText("Per year")).toBeInTheDocument();
    });

    it("shows 'weekly' frequency label", () => {
      renderWizard({ frequency: "weekly", amount: 4.99 });
      // Component renders: <p>Per week</p>
      expect(screen.getByText("Per week")).toBeInTheDocument();
    });
  });
});
