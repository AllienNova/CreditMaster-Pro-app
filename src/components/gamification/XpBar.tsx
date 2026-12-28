"use client";

import { cn } from "@/lib/utils";

interface XpBarProps {
  /** Percent of the way from this level to the next, from the server. */
  progress: number;
  xpToNextLevel: number;
  currentLevel: number;
  className?: string;
}

/** Level progress, drawn for the coloured panels it sits on. */
export function XpBar({ progress, xpToNextLevel, currentLevel, className }: XpBarProps) {
  const percent = Math.min(100, Math.max(0, progress));
  const caption =
    xpToNextLevel > 0
      ? `${xpToNextLevel.toLocaleString("en-US")} XP to level ${currentLevel + 1}`
      : "Top level reached";

  return (
    <div className={cn("w-full", className)}>
      <div
        role="progressbar"
        aria-label={`Level ${currentLevel} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={caption}
        className="h-2 overflow-hidden rounded-full bg-black/30"
      >
        <div
          className="h-full rounded-full bg-white transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2 text-sm text-white">{caption}</p>
    </div>
  );
}

export default XpBar;
