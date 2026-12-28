"use client";

/**
 * Streak Display Component
 * Shows current streak and XP multiplier
 */

import React from "react";
import { cn } from "@/lib/utils";

interface StreakDisplayProps {
  streak: number;
  multiplier: number;
  longestStreak?: number;
  size?: "sm" | "md" | "lg";
  showMultiplier?: boolean;
  className?: string;
}

const sizeConfig = {
  sm: { container: "px-2 py-1", text: "text-sm" },
  md: { container: "px-3 py-1.5", text: "text-base" },
  lg: { container: "px-4 py-2", text: "text-lg" },
};

export function StreakDisplay({
  streak,
  multiplier,
  longestStreak,
  size = "md",
  showMultiplier = true,
  className,
}: StreakDisplayProps) {
  const config = sizeConfig[size];

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-full bg-orange-100 dark:bg-orange-900/30",
        config.container,
        className,
      )}
    >
      <div className="flex flex-col">
        <span
          className={cn(
            "font-bold text-orange-800 dark:text-orange-200",
            config.text,
          )}
        >
          {streak}-day streak
        </span>

        {showMultiplier && multiplier > 1 && (
          <span className="text-xs text-orange-800 dark:text-orange-200">
            {multiplier.toFixed(2)}x XP bonus
          </span>
        )}
      </div>

      {longestStreak !== undefined && longestStreak > streak && (
        <div className="ml-2 pl-2 border-l border-orange-300 dark:border-orange-600">
          <span className="text-xs text-gray-500 dark:text-slate-400">
            Best: {longestStreak}d
          </span>
        </div>
      )}
    </div>
  );
}

export default StreakDisplay;
