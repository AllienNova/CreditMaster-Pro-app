import { render, screen } from "@testing-library/react";
import HeatmapComponent, { type HeatmapProps } from "../Heatmap";

const STEPS = Array.from({ length: 41 }, (_, step) => step / 40);
const MINIMUM_CONTRAST = 4.5;

const luminance = (color: string) => {
  const [r, g, b] = (color.match(/\d+/g) ?? []).map((channel) => {
    const share = Number(channel) / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (first: string, second: string) => {
  const [dark, light] = [luminance(first), luminance(second)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
};

it.each<NonNullable<HeatmapProps["colorScale"]>>([
  "blue",
  "green",
  "red",
  "purple",
])("keeps every number readable on the %s scale", (colorScale) => {
  render(
    <HeatmapComponent
      data={STEPS.map((value) => ({ x: `x${value}`, y: "row", value }))}
      xLabels={STEPS.map((value) => `x${value}`)}
      yLabels={["row"]}
      colorScale={colorScale}
    />,
  );
  const ratios = STEPS.map((value) => {
    const cell = screen.getByTitle(new RegExp(`^x${value}, row:`));
    const text = cell.querySelector("span") as HTMLElement;
    return contrast(text.style.color, cell.style.backgroundColor);
  });
  expect(ratios).toHaveLength(STEPS.length);
  expect(Math.min(...ratios)).toBeGreaterThanOrEqual(MINIMUM_CONTRAST);
});
