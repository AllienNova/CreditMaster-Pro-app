import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import WatchlistPage from "../page";

describe("Watchlist", () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = jest.fn(async () => ({
      ok: false,
    })) as unknown as typeof fetch;
  });

  it("has a labelled dialog that announces a duplicate symbol", async () => {
    render(<WatchlistPage />);
    const open = async () =>
      fireEvent.click(
        (await screen.findAllByRole("button", { name: /add/i }))[0],
      );
    const submit = () =>
      fireEvent.keyDown(screen.getByLabelText("Stock symbol"), {
        key: "Enter",
      });

    await open();
    expect(
      screen.getByRole("heading", { level: 2, name: "Add to Watchlist" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    for (let i = 0; i < 2; i++) {
      if (i > 0) await open();
      fireEvent.change(screen.getByLabelText("Stock symbol"), {
        target: { value: "acme" },
      });
      submit();
    }
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ACME is already in your watchlist",
    );
  });
});
