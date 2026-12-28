"use client";

import Link from "next/link";
import { fetchJson, useLoad } from "@/components/financial/useLoad";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
} from "@/components/financial/LoadStates";
import type {
  GamificationProgressResponse,
  UserAchievementWithDefinition,
} from "@/lib/gamification";

interface ProgressData {
  progress: GamificationProgressResponse;
  achievements: UserAchievementWithDefinition[];
}

async function loadProgress(): Promise<ProgressData> {
  const [progress, achievements] = await Promise.all([
    fetchJson<GamificationProgressResponse>("/api/gamification/progress"),
    fetchJson<{ data: { achievements: UserAchievementWithDefinition[] } }>(
      "/api/gamification/achievements",
    ),
  ]);
  return { progress, achievements: achievements.data.achievements };
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <p className="text-sm text-gray-600 dark:text-slate-300">{label}</p>
      <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
        {value}
      </p>
    </div>
  );
}

function AchievementItem({ item }: { item: UserAchievementWithDefinition }) {
  return (
    <li className="rounded-lg border border-gray-200 dark:border-slate-700 p-4">
      <h3 className="font-semibold text-gray-900 dark:text-white">
        {item.achievement.name}
      </h3>
      <p className="text-sm text-gray-600 dark:text-slate-300">
        {item.achievement.description}
      </p>
      <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
        {item.completedAt
          ? `Earned ${new Date(item.completedAt).toLocaleDateString()}`
          : `${Math.round(item.progressPercent)}% complete`}
      </p>
    </li>
  );
}

export default function ProgressPage() {
  const { data, loading, failed, reload } = useLoad(loadProgress);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 px-4 py-8 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Your progress
        </h1>

        {failed && (
          <LoadError
            message="We could not load your progress."
            onRetry={() => void reload()}
          />
        )}
        {loading && <LoadingPanel label="Loading your progress" />}
        {!loading && !failed && data && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                label={`Level ${data.progress.level.current}`}
                value={data.progress.level.title}
              />
              <StatCard
                label="Experience points earned"
                value={data.progress.xp.totalEarned.toLocaleString("en-US")}
              />
              <StatCard
                label="Current streak"
                value={`${data.progress.streak.days} ${data.progress.streak.days === 1 ? "day" : "days"}`}
              />
            </div>

            {data.achievements.length > 0 ? (
              <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
                  Achievements
                </h2>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.achievements.map((item) => (
                    <AchievementItem key={item.id} item={item} />
                  ))}
                </ul>
              </section>
            ) : (
              <EmptyPanel title="No achievements yet">
                <p className="text-gray-600 dark:text-slate-300 mb-4">
                  Achievements appear here once you have earned or started one.
                </p>
                <Link href="/financial/goals" className={ACTION_CLASS}>
                  Set a goal
                </Link>
              </EmptyPanel>
            )}
          </>
        )}
      </div>
    </div>
  );
}
