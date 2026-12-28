import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HoldingCreateSchema } from "@/lib/investments/holding-record";
import AddHoldingPage from "../page";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

function answerWith(ok: boolean, body: unknown) {
  const fetchMock = jest.fn(async () => ({ ok, json: async () => body }));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock as jest.Mock;
}

function fillAndSubmit() {
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill("Symbol *", "vti");
  fill("Number of Shares *", "2.5");
  fill("Cost per Share *", "200");
  fireEvent.click(screen.getByRole("button", { name: "ETFs" }));
  fireEvent.click(screen.getByRole("button", { name: "Add Holding" }));
}

it("sends a holding the server accepts", async () => {
  const fetchMock = answerWith(true, {});
  render(<AddHoldingPage />);
  fillAndSubmit();
  await waitFor(() =>
    expect(mockPush).toHaveBeenCalledWith("/investments/holdings"),
  );
  const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(HoldingCreateSchema.parse(sent)).toEqual({
    symbol: "VTI",
    shares: 2.5,
    averageCostBasis: 200,
    assetType: "etf",
  });
});

it("shows the server's reason and stays when the save fails", async () => {
  answerWith(false, { error: "Enter a valid symbol." });
  render(<AddHoldingPage />);
  fillAndSubmit();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Enter a valid symbol.",
  );
  expect(mockPush).not.toHaveBeenCalled();
});

it("marks the chosen type and announces what is missing", () => {
  const { container } = render(<AddHoldingPage />);
  const etfs = screen.getByRole("button", { name: "ETFs" });
  fireEvent.click(etfs);
  expect(etfs).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Stocks" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  fireEvent.submit(container.querySelector("form")!);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Please enter a stock symbol",
  );
});
