import { act, fireEvent, render, screen } from "@testing-library/react";
import PaymentCancelPage from "../cancel/page";
import PaymentSuccessPage from "../success/page";

const plans = [
  { id: "free", name: "Free" },
  { id: "pro", name: "Pro" },
];
const billing = (planId?: string) => ({
  ok: true,
  json: async () => ({ plans, subscription: planId ? { planId } : undefined }),
});
const fetchMock = jest.fn();
const realFetch = global.fetch;

/** Runs the page through all five checks, two seconds apart. */
const runAllChecks = () => act(() => jest.advanceTimersByTimeAsync(10_000));

describe("payment success page", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });
  afterEach(() => {
    jest.useRealTimers();
    global.fetch = realFetch;
  });

  it("names the plan that is on the account", async () => {
    fetchMock.mockResolvedValue(billing("pro"));
    render(<PaymentSuccessPage />);
    await runAllChecks();
    expect(screen.getByText("You are on the Pro plan")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/payment/billing");
  });

  it("waits for a plan that arrives late", async () => {
    fetchMock.mockResolvedValueOnce(billing("free")).mockResolvedValue(billing("pro"));
    render(<PaymentSuccessPage />);
    await runAllChecks();
    expect(screen.getByText("You are on the Pro plan")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never claims success for an account still on Free, and can check again", async () => {
    fetchMock.mockResolvedValue(billing("free"));
    render(<PaymentSuccessPage />);
    await runAllChecks();
    expect(screen.getByText("Your new plan is not showing yet")).toBeInTheDocument();
    expect(screen.queryByText(/You are on the/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(5);

    fetchMock.mockResolvedValue(billing("pro"));
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await runAllChecks();
    expect(screen.getByText("You are on the Pro plan")).toBeInTheDocument();
  });

  it.each([
    ["the request fails", { ok: false, status: 500 }],
    ["the response has no subscription", billing()],
  ])("shows an error when %s", async (_name, response) => {
    fetchMock.mockResolvedValue(response);
    render(<PaymentSuccessPage />);
    await runAllChecks();
    expect(screen.getByRole("alert")).toHaveTextContent("We could not check your plan.");
  });

  it("stops checking when the reader leaves", async () => {
    fetchMock.mockResolvedValue(billing("free"));
    const { unmount } = render(<PaymentSuccessPage />);
    await act(() => jest.advanceTimersByTimeAsync(0));
    unmount();
    await runAllChecks();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("payment cancel page", () => {
  it("says the plan has not changed and links back to the plans", () => {
    render(<PaymentCancelPage />);
    expect(screen.getByText("Your plan has not changed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
  });
});
