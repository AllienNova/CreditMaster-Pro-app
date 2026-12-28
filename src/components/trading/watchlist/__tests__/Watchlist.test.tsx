import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Watchlist } from "../Watchlist";

const item = (symbol: string, price: number) => ({
  symbol,
  name: `${symbol} Inc`,
  price,
  change: 1,
  changePercent: 1,
  volume: 1000,
  priceHistory: [],
});

describe("Watchlist", () => {
  it("removes the row asked for without opening it", () => {
    const onRemove = jest.fn();
    const onSelect = jest.fn();
    render(
      <Watchlist
        items={[item("AAA", 10), item("BBB", 20)]}
        onRemove={onRemove}
        onSelect={onSelect}
        showMiniCharts={false}
      />,
    );
    fireEvent.mouseOver(screen.getByText("BBB"));
    fireEvent.click(screen.getByRole("button", { name: "Remove BBB" }));
    expect(onRemove).toHaveBeenCalledWith("BBB");
    expect(onSelect).not.toHaveBeenCalled();
  });
});
