import type { ReactElement } from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  AreaChartComponent,
  BarChartComponent,
  ChartContainer,
  DonutChartComponent,
  HeatmapComponent,
  LineChartComponent,
  PieChartComponent,
  StackedBarChartComponent,
} from "..";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
const originalResizeObserver = global.ResizeObserver;

// jsdom has no layout, and recharts draws nothing in a zero-sized box.
beforeEach(() => {
  global.ResizeObserver = ResizeObserverStub;
  jest
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockReturnValue({ width: 500, height: 300 } as DOMRect);
});
afterEach(() => {
  global.ResizeObserver = originalResizeObserver;
  jest.restoreAllMocks();
});

const slices = [
  { name: "Rent", value: 1200 },
  { name: "Food", value: 340 },
];
const months = [
  { label: "Jan", value: 1200, saved: 50 },
  { label: "Feb", value: 900, saved: 75 },
];
const series = [
  { dataKey: "value", name: "Spent" },
  { dataKey: "saved", name: "Saved" },
];

const charts: Array<[string, ReactElement, string[]]> = [
  [
    "pie",
    <PieChartComponent key="p" data={slices} currency />,
    ["Rent", "$1,200"],
  ],
  [
    "donut",
    <DonutChartComponent key="d" data={slices} currency />,
    ["Rent", "$1,200"],
  ],
  [
    "area",
    <AreaChartComponent key="a" data={months} areas={series} currency />,
    ["Jan", "$1,200", "$50"],
  ],
  [
    "line",
    <LineChartComponent key="l" data={months} lines={series} currency />,
    ["Jan", "$1,200", "$50"],
  ],
  [
    "bar",
    <BarChartComponent key="b" data={months} currency />,
    ["Jan", "$1,200"],
  ],
  [
    "stacked bar",
    <StackedBarChartComponent key="s" data={months} stacks={series} currency />,
    ["Jan", "$1,200", "$50"],
  ],
];

describe.each(charts)("%s chart", (_name, chart, firstRow) => {
  it("takes no keyboard focus while hidden, and gives its values in a table", () => {
    const { container } = render(chart);

    const drawing = container.querySelector(".recharts-wrapper > svg");
    expect(drawing).toHaveAttribute("aria-hidden", "true");
    expect(drawing).not.toHaveAttribute("tabindex");

    const table = screen.getByRole("table");
    expect(screen.getByRole("img")).not.toContainElement(table);
    const row = within(table).getAllByRole("row")[1];
    expect(
      [...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
    ).toEqual(firstRow);
  });
});

it("says when a point has no value instead of showing 0", () => {
  render(
    <LineChartComponent
      data={[{ label: "Jan", value: Number.NaN }]}
      lines={[{ dataKey: "value", name: "Spent" }]}
    />,
  );
  expect(screen.getByRole("cell", { name: "No data" })).toBeInTheDocument();
});

it("renders no table for a chart without data", () => {
  render(<BarChartComponent data={[]} />);
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

describe("pie legend", () => {
  it("is plain text when slices cannot be chosen", () => {
    render(<PieChartComponent data={slices} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("chooses a slice from the keyboard-reachable legend", () => {
    const onSliceClick = jest.fn();
    render(
      <PieChartComponent
        data={slices}
        onSliceClick={onSliceClick}
        activeSlice="Rent"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Food/ }));
    expect(onSliceClick).toHaveBeenCalledWith(slices[1]);
  });
});

describe("Heatmap", () => {
  const data = [{ x: "AAA", y: "BBB", value: 0.83 }];

  it("keeps the decimals of a ratio and marks missing pairs", () => {
    render(
      <HeatmapComponent
        data={data}
        xLabels={["AAA", "CCC"]}
        yLabels={["BBB"]}
        showValues={false}
      />,
    );
    expect(screen.getByRole("cell", { name: "0.83" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "No data" })).toBeInTheDocument();
  });

  it("reports the chosen cell", () => {
    const onCellClick = jest.fn();
    render(
      <HeatmapComponent
        data={[...data, { x: "CCC", y: "BBB", value: 2 }]}
        xLabels={["AAA", "CCC"]}
        yLabels={["BBB"]}
        onCellClick={onCellClick}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "AAA, BBB: 0.83" }));
    expect(onCellClick).toHaveBeenCalledWith({
      x: "AAA",
      y: "BBB",
      value: 0.83,
    });
  });
});

describe("ChartContainer", () => {
  it("titles the chart at the level the page needs", () => {
    const { rerender } = render(
      <ChartContainer title="Split" titleLevel={2}>
        <p>chart</p>
      </ChartContainer>,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Split" }),
    ).toBeInTheDocument();
    rerender(
      <ChartContainer title="Split" error="Could not load">
        <p>chart</p>
      </ChartContainer>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load");
    expect(screen.getByRole("heading", { level: 3 })).toBeInTheDocument();
  });
});

/**
 * Clicks the first slice. recharts keys a slice by its angles, so each frame of
 * the opening animation replaces the node: look it up again for every event.
 */
const clickFirstSlice = async (container: HTMLElement) => {
  const slice = () => {
    const node = container.querySelector(".recharts-sector");
    if (!node) throw new Error("No slice was drawn");
    return node;
  };
  await waitFor(slice, { timeout: 3000 });
  fireEvent.mouseEnter(slice());
  fireEvent.mouseLeave(slice());
  fireEvent.click(slice());
};

describe("chart options", () => {
  it("draws horizontal bars, single and stacked", () => {
    const { container } = render(
      <>
        <BarChartComponent data={months} bars={series} horizontal showLegend />
        <StackedBarChartComponent data={months} stacks={series} horizontal />
      </>,
    );
    expect(container.querySelectorAll(".recharts-wrapper")).toHaveLength(2);
    expect(screen.getAllByRole("table")).toHaveLength(2);
  });

  it("labels the axes and dashes a line", () => {
    const { container } = render(
      <LineChartComponent
        data={months}
        lines={[{ dataKey: "value", name: "Spent", dashed: true, dot: false }]}
        xAxisLabel="Month"
        yAxisLabel="Amount"
        showLegend={false}
      />,
    );
    expect(screen.getByText("Month")).toBeInTheDocument();
    expect(screen.getByText("Amount")).toBeInTheDocument();
    expect(container.querySelector(".recharts-line")).toBeInTheDocument();
  });

  it("labels the middle of a donut and reports a clicked slice", async () => {
    const onSliceClick = jest.fn();
    const { container } = render(
      <DonutChartComponent
        data={slices}
        centerLabel="Total spent"
        onSliceClick={onSliceClick}
      />,
    );
    expect(screen.getByText("Total spent")).toBeInTheDocument();
    await clickFirstSlice(container);
    expect(onSliceClick).toHaveBeenCalledWith(slices[0]);
  });

  it("reports a clicked pie slice", async () => {
    const onSliceClick = jest.fn();
    const { container } = render(
      <PieChartComponent
        data={slices}
        onSliceClick={onSliceClick}
        showLegend={false}
      />,
    );
    await clickFirstSlice(container);
    expect(onSliceClick).toHaveBeenCalledWith(slices[0]);
  });
});
