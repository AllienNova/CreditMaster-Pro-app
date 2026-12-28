"use client";

/**
 * Rewards dashboard: XP, level, streak, daily quests and badges, all read from
 * /api/gamification/*. A read that fails is shown as a failure, never as zero.
 */

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { BadgeCard } from "./BadgeCard";
import { XpBar } from "./XpBar";
import { StreakDisplay } from "./StreakDisplay";
import { QuestCard } from "./QuestCard";
import type {
  GamificationProgressResponse,
  BadgeDefinition,
  DailyQuest,
} from "@/lib/gamification";

interface GamifiedDashboardProps {
  className?: string;
}

interface BadgeLists {
  earned: { badge: BadgeDefinition; earnedAt: string }[];
  inProgress: { badge: BadgeDefinition; progressPercent: number }[];
}

interface QuestEntry {
  quest: DailyQuest;
  isCompleted: boolean;
}

/** null means the read failed; it is not the same as "none". */
interface RewardsData {
  progress: GamificationProgressResponse | null;
  badges: BadgeLists | null;
  quests: QuestEntry[] | null;
}

const CARD =
  "bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700";
const CARD_HEADING = "text-lg font-semibold text-gray-900 dark:text-white";
const MUTED = "text-gray-600 dark:text-slate-400";

async function read<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

async function loadRewards(): Promise<RewardsData> {
  const [progress, badges, quests] = await Promise.all([
    read<GamificationProgressResponse>("/api/gamification/progress"),
    read<Partial<BadgeLists>>("/api/gamification/badges"),
    read<{ today?: QuestEntry[] }>("/api/gamification/quests"),
  ]);
  return {
    progress,
    badges: badges && {
      earned: badges.earned ?? [],
      inProgress: badges.inProgress ?? [],
    },
    quests: quests && (quests.today ?? []),
  };
}

function Unavailable({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="py-4 text-center">
      <p className="text-red-600 dark:text-red-400">We could not load {what}.</p>
      <button
        type="button"
        onClick={onRetry}
        aria-label={`Try loading ${what} again`}
        className="mt-3 rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-900 hover:bg-gray-50 dark:border-slate-600 dark:text-white dark:hover:bg-slate-700"
      >
        Try again
      </button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className={cn("text-sm", MUTED)}>{label}</dt>
      <dd className="text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
        {value}
      </dd>
    </div>
  );
}

export function GamifiedDashboard({ className }: GamifiedDashboardProps) {
  const [data, setData] = useState<RewardsData | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(
    null,
  );

  const reload = useCallback(async () => setData(await loadRewards()), []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const send = async (
    url: string,
    body: Record<string, string> | undefined,
    describe: (result: Record<string, unknown>) => string,
  ) => {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
      });
      const result = (await response.json()) as Record<string, unknown>;
      if (!response.ok) throw new Error(String(result.error ?? ""));
      setNotice({ text: describe(result), failed: false });
      await reload();
    } catch {
      setNotice({
        text: "That did not go through. Nothing was added. Please try again.",
        failed: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const checkIn = () =>
    send("/api/gamification/progress", undefined, (result) =>
      result.levelUp
        ? `You reached level ${result.newLevel}: ${result.newTitle}.`
        : result.xpEarned === 0
          ? "You already checked in today."
          : `Checked in. You earned ${result.xpEarned} XP.`,
    );

  const completeQuest = (questId: string) =>
    send("/api/gamification/quests", { questId }, (result) =>
      `Quest completed. You earned ${result.xpEarned} XP.`,
    );

  if (!data) {
    return (
      <div role="status" className={cn("p-6", MUTED, className)}>
        Loading your rewards...
      </div>
    );
  }

  const { progress, badges, quests } = data;

  return (
    <div className={cn("space-y-6", className)}>
      <section aria-labelledby="rewards-progress" className={CARD}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="rewards-progress" className={CARD_HEADING}>
            {progress
              ? `Level ${progress.level.current}: ${progress.level.title}`
              : "Your progress"}
          </h2>
          {progress && (
            <StreakDisplay
              streak={progress.streak.days}
              multiplier={progress.streak.multiplier}
              longestStreak={progress.streak.longestStreak}
              size="md"
            />
          )}
        </div>

        {progress ? (
          <>
            <div className="rounded-lg bg-emerald-800 p-4">
              <XpBar
                progress={progress.level.progress}
                xpToNextLevel={progress.xp.toNextLevel}
                currentLevel={progress.level.current}
              />
            </div>
            <dl className="mt-5 grid grid-cols-3 gap-4">
              <Stat
                label="Total XP"
                value={progress.xp.totalEarned.toLocaleString("en-US")}
              />
              <Stat label="Day streak" value={String(progress.streak.days)} />
              <Stat
                label="Badges"
                value={badges ? String(badges.earned.length) : "Unknown"}
              />
            </dl>
            <button
              type="button"
              onClick={checkIn}
              disabled={busy}
              className="mt-5 w-full rounded-lg bg-emerald-700 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              Check in for today
            </button>
          </>
        ) : (
          <Unavailable what="your progress" onRetry={reload} />
        )}

        {notice && (
          <p
            role={notice.failed ? "alert" : "status"}
            className={cn(
              "mt-4 text-sm",
              notice.failed
                ? "text-red-600 dark:text-red-400"
                : "text-emerald-700 dark:text-emerald-400",
            )}
          >
            {notice.text}
          </p>
        )}
      </section>

      <section aria-labelledby="rewards-quests" className={CARD}>
        <div className="mb-4 flex items-center justify-between">
          <h2 id="rewards-quests" className={CARD_HEADING}>
            Daily quests
          </h2>
          {quests && quests.length > 0 && (
            <span className={cn("text-sm", MUTED)}>
              {quests.filter((q) => q.isCompleted).length} of {quests.length} done
            </span>
          )}
        </div>
        {!quests && <Unavailable what="today's quests" onRetry={reload} />}
        {quests?.length === 0 && (
          <p className={MUTED}>There are no quests today.</p>
        )}
        <div className="space-y-3">
          {quests?.map(({ quest, isCompleted }) => (
            <QuestCard
              key={quest.id}
              quest={quest}
              isCompleted={isCompleted}
              disabled={busy}
              onComplete={() => completeQuest(quest.id)}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="rewards-badges" className={CARD}>
        <div className="mb-4 flex items-center justify-between">
          <h2 id="rewards-badges" className={CARD_HEADING}>
            Your badges
          </h2>
          <Link
            href="/badges"
            className="text-sm font-medium text-emerald-700 underline underline-offset-2 dark:text-emerald-400"
          >
            See all badges
          </Link>
        </div>
        {!badges && <Unavailable what="your badges" onRetry={reload} />}
        {badges?.earned.length === 0 && (
          <p className={MUTED}>
            You have not earned a badge yet. Quests and challenges are the way in.
          </p>
        )}
        {badges && badges.earned.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {badges.earned.slice(0, 6).map(({ badge, earnedAt }) => (
              <BadgeCard
                key={badge.id}
                badge={badge}
                isEarned
                earnedDate={earnedAt}
                size="sm"
              />
            ))}
          </div>
        )}
        {badges && badges.inProgress.length > 0 && (
          <>
            <h3 className={cn("mb-2 mt-5 text-sm font-medium", MUTED)}>
              Started, not earned yet
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {badges.inProgress.slice(0, 6).map(({ badge, progressPercent }) => (
                <BadgeCard
                  key={badge.id}
                  badge={badge}
                  isEarned={false}
                  progress={progressPercent}
                  size="sm"
                />
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default GamifiedDashboard;
