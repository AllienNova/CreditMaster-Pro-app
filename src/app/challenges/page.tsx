"use client";

/**
 * Community challenges: what is open, what is coming, and who has finished the
 * most. Each list has its own failure state, so a failed read is never shown
 * as "none".
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface Challenge {
  id: string;
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  goalValue: number;
  goalUnit: string;
  participants: number;
  xpReward: number;
  userProgress?: number;
  userJoined?: boolean;
}

interface Leader {
  rank: number;
  displayName: string;
  /** Challenges completed. */
  value: number;
  isCurrentUser?: boolean;
}

type Tab = "active" | "upcoming";
/** null means that read failed. */
interface Data {
  active: Challenge[] | null;
  upcoming: Challenge[] | null;
  leaders: Leader[] | null;
}

const HOUR = 60 * 60 * 1000;
const CARD =
  "rounded-xl border border-gray-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800";
const MUTED = "text-sm text-gray-600 dark:text-slate-300";
const HEADING = "text-lg font-semibold text-gray-900 dark:text-white";
const BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-medium";

function timeLeft(endDate: string): string {
  const hours = Math.floor((new Date(endDate).getTime() - Date.now()) / HOUR);
  if (Number.isNaN(hours)) return "No end date";
  if (hours < 0) return "Ended";
  if (hours < 1) return "Ends within the hour";
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} left`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} left`;
}

async function readList<T>(url: string, key: string): Promise<T[] | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const list = ((await res.json()) as Record<string, unknown>)[key];
    return Array.isArray(list) ? (list as T[]) : null;
  } catch {
    return null;
  }
}

function ReadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className={CARD}>
      <p className={MUTED}>We could not load {what}.</p>
      <button
        type="button"
        onClick={onRetry}
        className={`${BUTTON} mt-3 border border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700`}
      >
        Try again
      </button>
    </div>
  );
}

function OwnProgress({ challenge }: { challenge: Challenge }) {
  const done = challenge.userProgress ?? 0;
  const { goalValue, goalUnit, name } = challenge;
  return (
    <div className="mt-4">
      <p className="text-sm font-medium text-gray-900 dark:text-white">
        You have joined: {done} of {goalValue} {goalUnit}
      </p>
      {goalValue > 0 && (
        <progress
          aria-label={`Your progress in ${name}`}
          value={Math.min(done, goalValue)}
          max={goalValue}
          className="mt-2 h-2 w-full accent-emerald-600"
        />
      )}
    </div>
  );
}

interface CardProps {
  challenge: Challenge;
  tab: Tab;
  joining: boolean;
  onJoin: (id: string) => void;
}

function ChallengeCard({ challenge, tab, joining, onJoin }: CardProps) {
  const when =
    tab === "upcoming"
      ? `Starts ${new Date(challenge.startDate).toLocaleDateString()}`
      : timeLeft(challenge.endDate);
  return (
    <li className={CARD}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-semibold text-gray-900 dark:text-white">
            {challenge.name}
          </h3>
          <p className={`mt-1 ${MUTED}`}>{challenge.description}</p>
        </div>
        {!challenge.userJoined && tab === "active" && (
          <button
            type="button"
            aria-label={`Join ${challenge.name}`}
            disabled={joining}
            onClick={() => onJoin(challenge.id)}
            className={`${BUTTON} bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60`}
          >
            {joining ? "Joining" : "Join"}
          </button>
        )}
      </div>
      <p className={`mt-3 ${MUTED}`}>
        Goal: {challenge.goalValue} {challenge.goalUnit}. {when}.{" "}
        {challenge.participants.toLocaleString()} taking part.{" "}
        {challenge.xpReward} XP.
      </p>
      {challenge.userJoined && <OwnProgress challenge={challenge} />}
    </li>
  );
}

function Leaders({ leaders }: { leaders: Leader[] }) {
  if (leaders.length === 0) {
    return (
      <p className={`mt-2 ${MUTED}`}>Nobody has completed a challenge yet.</p>
    );
  }
  return (
    <ol className="mt-3 space-y-2">
      {leaders.map((leader) => (
        <li
          key={leader.rank}
          className="flex justify-between gap-3 text-sm text-gray-900 dark:text-white"
        >
          <span className={leader.isCurrentUser ? "font-semibold" : ""}>
            {leader.rank}. {leader.displayName}
            {leader.isCurrentUser ? " (you)" : ""}
          </span>
          <span className="text-gray-600 dark:text-slate-300">
            {leader.value} completed
          </span>
        </li>
      ))}
    </ol>
  );
}

export default function ChallengesPage() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>("active");
  const [joining, setJoining] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    const [active, upcoming, leaders] = await Promise.all([
      readList<Challenge>(
        "/api/gamification/challenges?status=active",
        "challenges",
      ),
      readList<Challenge>(
        "/api/gamification/challenges?status=upcoming",
        "challenges",
      ),
      readList<Leader>("/api/gamification/leaderboard?type=challenge", "entries"),
    ]);
    setData({ active, upcoming, leaders });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const join = async (id: string) => {
    setJoining(id);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/gamification/challenges/${encodeURIComponent(id)}/join`,
        { method: "POST" },
      );
      const body = await res.json().catch(() => null);
      setNotice(
        res.ok
          ? { ok: true, text: "You have joined the challenge." }
          : {
              ok: false,
              text: body?.error ?? "We could not add you to that challenge.",
            },
      );
      await load();
    } catch {
      setNotice({ ok: false, text: "We could not add you to that challenge." });
    } finally {
      setJoining(null);
    }
  };

  const list = data?.[tab];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
        Community challenges
      </h1>
      <p className="mt-1 text-gray-600 dark:text-slate-300">
        Take on a money goal alongside other members and earn XP.
      </p>

      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`mt-4 ${CARD} text-sm text-gray-900 dark:text-white`}
        >
          {notice.text}
        </p>
      )}

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section aria-labelledby="challenge-list" className="lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="challenge-list" className={HEADING}>
              Challenges
            </h2>
            <div className="flex gap-2">
              {(["active", "upcoming"] as const).map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={tab === name}
                  onClick={() => setTab(name)}
                  className={`${BUTTON} ${
                    tab === name
                      ? "bg-emerald-600 text-white"
                      : "border border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {name === "active" ? "Active" : "Upcoming"}
                </button>
              ))}
            </div>
          </div>
          {!data ? (
            <p role="status" className={MUTED}>
              Loading challenges
            </p>
          ) : list === null || list === undefined ? (
            <ReadFailed what={`${tab} challenges`} onRetry={load} />
          ) : list.length === 0 ? (
            <div className={CARD}>
              <p className="font-medium text-gray-900 dark:text-white">
                No {tab} challenges
              </p>
              <p className={`mt-1 ${MUTED}`}>
                <Link
                  href="/rewards"
                  className="text-emerald-700 underline"
                >
                  Your daily quests
                </Link>{" "}
                are another way to earn XP.
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {list.map((challenge) => (
                <ChallengeCard
                  key={challenge.id}
                  challenge={challenge}
                  tab={tab}
                  joining={joining === challenge.id}
                  onJoin={join}
                />
              ))}
            </ul>
          )}
        </section>

        {data && (
          <section aria-labelledby="challenge-leaders">
            {data.leaders === null ? (
              <>
                <h2 id="challenge-leaders" className={`mb-4 ${HEADING}`}>
                  Leaderboard
                </h2>
                <ReadFailed what="the leaderboard" onRetry={load} />
              </>
            ) : (
              <div className={CARD}>
                <h2 id="challenge-leaders" className={HEADING}>
                  Leaderboard
                </h2>
                <Leaders leaders={data.leaders} />
                <Link
                  href="/leaderboard"
                  className="mt-4 inline-block text-sm font-medium text-emerald-700 underline"
                >
                  View the full leaderboard
                </Link>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
