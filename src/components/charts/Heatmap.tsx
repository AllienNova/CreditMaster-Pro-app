"use client";

/**
 * Heatmap Component
 *
 * Displays data intensity using color gradients in a grid format.
 * Used for spending patterns by day/time, activity heatmaps, etc.
 */

import { useMemo } from "react";
import { formatCurrency, formatNumber } from "./chartUtils";

export interface HeatmapDataPoint {
  x: string | number;
  y: string | number;
  value: number;
}

export interface HeatmapProps {
  data: HeatmapDataPoint[];
  xLabels: string[];
  yLabels: string[];
  height?: number;
  colorScale?: "blue" | "green" | "red" | "purple" | "custom";
  customColors?: { low: string; mid: string; high: string };
  showValues?: boolean;
  currency?: boolean;
  cellSize?: number;
  onCellClick?: (point: HeatmapDataPoint) => void;
  className?: string;
  /** Accessible label for the chart */
  ariaLabel?: string;
}

const COLOR_SCALES: Record<string, { low: string; mid: string; high: string }> =
  {
    blue: { low: "#EFF6FF", mid: "#60A5FA", high: "#1D4ED8" },
    green: { low: "#ECFDF5", mid: "#34D399", high: "#059669" },
    red: { low: "#FEF2F2", mid: "#F87171", high: "#DC2626" },
    purple: { low: "#FAF5FF", mid: "#A78BFA", high: "#7C3AED" },
  };

export default function HeatmapComponent({
  data,
  xLabels,
  yLabels,
  height = 300,
  colorScale = "blue",
  customColors,
  showValues = true,
  currency = false,
  cellSize = 40,
  onCellClick,
  className = "",
  ariaLabel,
}: HeatmapProps) {
  const colors = customColors || COLOR_SCALES[colorScale];

  // Generate accessible description
  const accessibleDescription =
    ariaLabel ||
    `Heatmap with ${xLabels.length} columns and ${yLabels.length} rows`;

  // Create a map for quick value lookup
  const valueMap = useMemo(() => {
    const map = new Map<string, number>();
    data.forEach((point) => {
      map.set(`${point.x}-${point.y}`, point.value);
    });
    return map;
  }, [data]);

  // Calculate min/max for color scaling
  const { minValue, maxValue } = useMemo(() => {
    if (data.length === 0) return { minValue: 0, maxValue: 0 };
    const values = data.map((d) => d.value);
    return { minValue: Math.min(...values), maxValue: Math.max(...values) };
  }, [data]);

  // Interpolate color based on value
  const getColor = (value: number): string => {
    if (maxValue === minValue) return colors.mid;
    const ratio = (value - minValue) / (maxValue - minValue);
    if (ratio <= 0.5) {
      // Interpolate between low and mid
      return interpolateColor(colors.low, colors.mid, ratio * 2);
    } else {
      // Interpolate between mid and high
      return interpolateColor(colors.mid, colors.high, (ratio - 0.5) * 2);
    }
  };

  const formatValue = (value: number): string => {
    if (currency) return formatCurrency(value);
    // formatNumber drops decimals, which would turn a ratio of 0.83 into 1.
    return Number.isInteger(value) ? formatNumber(value) : value.toFixed(2);
  };

  const renderCell = (xLabel: string, yLabel: string) => {
    const value = valueMap.get(`${xLabel}-${yLabel}`);
    const size = { width: cellSize, height: cellSize, minWidth: cellSize };

    if (value === undefined) {
      return (
        <div
          className="rounded border border-dashed border-gray-300 dark:border-slate-600"
          style={size}
          title={`${xLabel}, ${yLabel}: No data`}
        >
          <span className="sr-only">No data</span>
        </div>
      );
    }

    const backgroundColor = getColor(value);
    const title = `${xLabel}, ${yLabel}: ${formatValue(value)}`;
    const text = (
      <span
        className={
          showValues
            ? `font-medium ${currency ? "text-[10px]" : "text-xs"}`
            : "sr-only"
        }
        style={{ color: readableTextColor(backgroundColor) }}
      >
        {formatValue(value)}
      </span>
    );
    const cellClass = "flex items-center justify-center rounded";

    return onCellClick ? (
      <button
        type="button"
        onClick={() => onCellClick({ x: xLabel, y: yLabel, value })}
        className={`${cellClass} transition-all hover:ring-2 hover:ring-blue-400 focus:ring-2 focus:ring-blue-500 focus:outline-none`}
        style={{ ...size, backgroundColor }}
        aria-label={title}
        title={title}
      >
        {text}
      </button>
    ) : (
      <div
        className={cellClass}
        style={{ ...size, backgroundColor }}
        title={title}
      >
        {text}
      </div>
    );
  };

  return (
    <div
      className={`w-full overflow-x-auto ${className}`}
      style={{ minHeight: height }}
      role="region"
      aria-label={accessibleDescription}
      tabIndex={0}
    >
      <div className="inline-block min-w-full">
        <table className="border-separate border-spacing-1">
          <caption className="sr-only">{accessibleDescription}</caption>
          <thead>
            <tr>
              <td style={{ minWidth: cellSize }} />
              {xLabels.map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="text-xs text-gray-500 dark:text-slate-400 text-center font-medium"
                  style={{ width: cellSize, minWidth: cellSize }}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {yLabels.map((yLabel) => (
              <tr key={yLabel}>
                <th
                  scope="row"
                  className="text-xs text-gray-500 dark:text-slate-400 text-right font-medium pr-1"
                >
                  {yLabel}
                </th>
                {xLabels.map((xLabel) => (
                  <td key={xLabel} className="p-0">
                    {renderCell(xLabel, yLabel)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {/* Legend */}
        <div className="flex items-center gap-2 mt-4">
          <span className="text-xs text-gray-600 dark:text-slate-400">Low</span>
          <div className="flex h-3 w-32 rounded overflow-hidden">
            <div className="flex-1" style={{ backgroundColor: colors.low }} />
            <div className="flex-1" style={{ backgroundColor: colors.mid }} />
            <div className="flex-1" style={{ backgroundColor: colors.high }} />
          </div>
          <span className="text-xs text-gray-600 dark:text-slate-400">
            High
          </span>
        </div>
      </div>
    </div>
  );
}

// Helper functions

/** WCAG relative luminance of an sRGB colour. */
function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }) {
  const [red, green, blue] = [r, g, b].map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Luminance at which black and white text contrast equally (4.58:1). */
const EQUAL_CONTRAST_LUMINANCE = 0.179;

/** Black or white, whichever contrasts more. Always at least 4.5:1. */
function readableTextColor(background: string): string {
  const rgb = hexToRgb(background);
  if (!rgb) return "#000000";
  return relativeLuminance(rgb) > EQUAL_CONTRAST_LUMINANCE
    ? "#000000"
    : "#FFFFFF";
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : null;
}

function interpolateColor(
  color1: string,
  color2: string,
  ratio: number,
): string {
  const rgb1 = hexToRgb(color1);
  const rgb2 = hexToRgb(color2);
  if (!rgb1 || !rgb2) return color1;

  const r = Math.round(rgb1.r + (rgb2.r - rgb1.r) * ratio);
  const g = Math.round(rgb1.g + (rgb2.g - rgb1.g) * ratio);
  const b = Math.round(rgb1.b + (rgb2.b - rgb1.b) * ratio);

  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}
