"use client";

/**
 * Quest Card Component
 * One daily quest, with a button to mark it done
 */

import React from "react";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import type { DailyQuest } from "@/lib/gamification";

interface QuestCardProps {
  quest: DailyQuest;
  isCompleted: boolean;
  disabled?: boolean;
  onComplete?: () => void;
  className?: string;
}

export function QuestCard({
  quest,
  isCompleted,
  disabled = false,
  onComplete,
  className,
}: QuestCardProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between p-3 rounded-lg border transition-all",
        isCompleted
          ? "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800"
          : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 ",
        className,
      )}
    >
      {/* Checkbox */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onComplete}
          disabled={isCompleted || disabled}
          aria-label={
            isCompleted ? `${quest.name}: done` : `Mark done: ${quest.name}`
          }
          className={cn(
            "w-6 h-6 shrink-0 rounded-md border-2 flex items-center justify-center transition-all",
            isCompleted
              ? "bg-emerald-700 border-emerald-700 text-white"
              : "border-gray-300 dark:border-slate-600 hover:border-emerald-500 dark:hover:border-emerald-400",
          )}
        >
          {isCompleted && <Icon name="check" className="h-4 w-4" />}
        </button>

        {/* Quest info */}
        <div className="flex flex-col">
          <span
            className={cn(
              "font-medium",
              isCompleted
                ? "text-green-700 dark:text-green-400 line-through"
                : "text-gray-900 dark:text-white",
            )}
          >
            {quest.name}
          </span>
          <span className="text-sm text-gray-500 dark:text-slate-400">
            {quest.description}
          </span>
        </div>
      </div>

      {/* Reward */}
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "font-semibold",
            isCompleted
              ? "text-green-600 dark:text-green-400"
              : "text-emerald-700 dark:text-emerald-400",
          )}
        >
          +{quest.xpReward} XP
        </span>
      </div>
    </div>
  );
}

export default QuestCard;
