import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import BillsSubscriptions from "../BillsSubscriptions";

const mockUser = { id: "user-1", email: "test@test.com" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
  }),
}));

const mockError = jest.fn();
const mockSuccess = jest.fn();
jest.mock("@/components/ui/Toast", () => ({
  useToast: () => ({ error: mockError, success: mockSuccess }),
}));

jest.mock("@/components/ui", () => ({
  Modal: ({
    isOpen,
    children,
  }: {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    children: React.ReactNode;
  }) => (isOpen ? <div data-testid="modal">{children}</div> : null),
  ConfirmDialog: ({
    isOpen,
  }: {
    isOpen: boolean;
    onConfirm: () => void;
    onCancel: () => void;
    title: string;
    message: string;
  }) => (isOpen ? <div data-testid="confirm-dialog" /> : null),
}));

jest.mock("@/components/charts", () => ({
  PieChartComponent: () => <div data-testid="pie-chart" />,
  LineChartComponent: () => <div data-testid="line-chart" />,
  ChartContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="chart-container">{children}</div>
  ),
}));

jest.mock("@/lib/financial/types/bill.types", () => ({}));

jest.mock("../AIBillsOptimizer", () => ({
  __esModule: true,
  default: () => <div data-testid="ai-bills-optimizer" />,
}));

const mockBillsData = {
  bills: [
    {
      id: "bill-1",
      userId: "user-1",
      merchantName: "Internet Service",
      category: "internet" as const,
      amount: 100,
      frequency: "monthly" as const,
      nextDueDate: "2026-03-01",
      status: "active" as const,
      isAutoPay: true,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    },
  ],
};

const mockSummaryData = {
  summary: {
    totalMonthly: 100,
    totalYearly: 1200,
    upcomingCount: 1,
    overdueCount: 0,
    subscriptionTotal: 0,
    billsTotal: 100,
  },
};

describe("BillsSubscriptions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders loading state initially", () => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;

    render(<BillsSubscriptions />);
    expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  it("displays bills data after loading", async () => {
    global.fetch = jest.fn((url: string) => {
      if (typeof url === "string" && url.includes("summary")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockSummaryData),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockBillsData),
      });
    }) as jest.Mock;

    render(<BillsSubscriptions />);

    await waitFor(() => {
      expect(
        screen.getAllByText("Internet Service").length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it("displays summary information", async () => {
    global.fetch = jest.fn((url: string) => {
      if (typeof url === "string" && url.includes("summary")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockSummaryData),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockBillsData),
      });
    }) as jest.Mock;

    render(<BillsSubscriptions />);

    await waitFor(() => {
      expect(
        screen.getAllByText("Internet Service").length,
      ).toBeGreaterThanOrEqual(1);
    });

    // Should show the AI Bills Optimizer
    expect(screen.getByTestId("ai-bills-optimizer")).toBeInTheDocument();
  });

  it("shows error UI when fetch fails", async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new Error("Network error")),
    ) as jest.Mock;

    render(<BillsSubscriptions />);

    await waitFor(() => {
      expect(screen.getByText("Error Loading Bills")).toBeInTheDocument();
    });

    expect(screen.getByText("Try Again")).toBeInTheDocument();
  });

  it("handles empty bills list", async () => {
    global.fetch = jest.fn((url: string) => {
      if (typeof url === "string" && url.includes("summary")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              summary: {
                totalMonthly: 0,
                totalYearly: 0,
                upcomingCount: 0,
                overdueCount: 0,
                subscriptionTotal: 0,
                billsTotal: 0,
              },
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ bills: [] }),
      });
    }) as jest.Mock;

    render(<BillsSubscriptions />);

    await waitFor(() => {
      expect(
        document.querySelector(".animate-pulse"),
      ).not.toBeInTheDocument();
    });
  });

  describe("with bills on different cycles", () => {
    const utcDay = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T00:00:00.000Z`;
    };
    const bill = (over: Record<string, unknown>) => ({
      ...mockBillsData.bills[0],
      ...over,
    });

    beforeEach(() => {
      global.fetch = jest.fn(async (url: string) => ({
        ok: true,
        json: async () =>
          url.includes("detect")
            ? {
                detectedBills: [
                  {
                    merchantName: "Hooli Video",
                    category: "streaming",
                    amount: 12,
                    frequency: "monthly",
                    confidence: 0.93,
                    nextDueDate: utcDay(9),
                  },
                ],
              }
            : {
                bills: [
                  bill({ id: "b1", merchantName: "Rent Co", amount: 1000, nextDueDate: utcDay(0) }),
                  bill({ id: "b2", merchantName: "Insurer", amount: 1200, frequency: "yearly", nextDueDate: utcDay(40) }),
                  bill({ id: "b3", merchantName: "Late Co", amount: 0, nextDueDate: utcDay(-2) }),
                  bill({ id: "b4", merchantName: "Old Co", amount: 999, status: "cancelled", nextDueDate: utcDay(3) }),
                ],
              },
      })) as unknown as typeof fetch;
    });

    const statValue = (label: string) =>
      screen.getByText(label, { selector: "p" }).parentElement?.textContent;

    it("averages each cycle per month and leaves out cancelled bills", async () => {
      render(<BillsSubscriptions />);
      await screen.findAllByText("Rent Co");
      expect(statValue("Monthly Total")).toContain("$1,100.00");
      expect(statValue("Active Bills")).toContain("3");
      expect(statValue("Due Soon")).toContain("1");
      expect(statValue("Overdue")).toContain("1");
    });

    it("does not call a bill due today overdue", async () => {
      render(<BillsSubscriptions />);
      await screen.findAllByText("Rent Co");
      expect(screen.getAllByText("Due today").length).toBeGreaterThan(0);
      expect(screen.getAllByText("2 days overdue").length).toBeGreaterThan(0);
    });

    it("keeps focus while typing in the bill form", async () => {
      render(<BillsSubscriptions />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Edit Insurer" }),
      );
      const amount = screen.getByLabelText(/amount/i);
      amount.focus();
      fireEvent.change(amount, { target: { value: "1300" } });
      expect(screen.getByLabelText(/amount/i)).toBe(amount);
      expect(amount).toHaveFocus();
    });
  });
});
