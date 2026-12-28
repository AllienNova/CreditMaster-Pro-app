"use client";

/** Every badge: earned, started and not started yet. */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { BadgeCard } from "@/components/gamification";
import { Modal } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import type { BadgeCategory, BadgeDefinition } from "@/lib/gamification";

interface EarnedBadge {
  badge: BadgeDefinition;
  earnedAt: string;
}

interface StartedBadge {
  badge: BadgeDefinition;
  progressPercent: number;
}

interface BadgeData {
  earned: EarnedBadge[];
  inProgress: StartedBadge[];
  locked: BadgeDefinition[];
}

type Filter = BadgeCategory | "all";

const CATEGORIES: Record<BadgeCategory, { label: string; icon: string }> = {
  savings: { label: "Savings", icon: "wallet" },
  debt: { label: "Debt", icon: "scissors" },
  budget: { label: "Budgeting", icon: "calculator" },
  credit: { label: "Credit", icon: "credit-card" },
  investing: { label: "Investing", icon: "trending-up" },
  trading: { label: "Trading", icon: "chart-bar" },
  streak: { label: "Streaks", icon: "fire" },
  community: { label: "Community", icon: "users" },
  special: { label: "Special", icon: "star" },
  tax: { label: "Taxes", icon: "document-chart" },
};

const LINK =
  "text-sm font-medium text-emerald-700 underline underline-offset-2 dark:text-emerald-400";
const PANEL =
  "rounded-xl border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800";

async function readBadges(): Promise<BadgeData | null> {
  try {
    const response = await fetch("/api/gamification/badges");
    if (!response.ok) return null;
    const body = (await response.json()) as Partial<BadgeData>;
    return {
      earned: body.earned ?? [],
      inProgress: body.inProgress ?? [],
      locked: body.locked ?? [],
    };
  } catch {
    return null;
  }
}

function FilterButton({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors ${
        selected
          ? "bg-emerald-700 text-white"
          : "bg-white text-gray-700 hover:bg-gray-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
      }`}
    >
      {children}
    </button>
  );
}

function BadgeSection({ title, children }: { title: string; children: ReactNode[] }) {
  if (children.length === 0) return null;
  return (
    <section className="mb-10">
      <h2 className="mb-4 text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">{children}</div>
    </section>
  );
}

function BadgeDetail({ badge }: { badge: BadgeDefinition }) {
  const category = CATEGORIES[badge.category];
  return (
    <div className="text-center">
      <p aria-hidden="true" className="text-5xl">
        {badge.icon}
      </p>
      <p className="mt-4 text-base text-gray-700 dark:text-slate-300">{badge.description}</p>
      <p className="mt-4 text-sm text-gray-600 dark:text-slate-400">
        {category.label}, <span className="capitalize">{badge.rarity}</span>, {badge.xpReward} XP
      </p>
    </div>
  );
}

function BadgeGroups({
  data,
  filter,
  onOpen,
}: {
  data: BadgeData;
  filter: Filter;
  onOpen: (badge: BadgeDefinition) => void;
}) {
  const shown = (badge: BadgeDefinition) => filter === "all" || badge.category === filter;
  const earned = data.earned.filter(({ badge }) => shown(badge));
  const inProgress = data.inProgress.filter(({ badge }) => shown(badge));
  const locked = data.locked.filter(shown);

  if (earned.length + inProgress.length + locked.length === 0) {
    return (
      <div className={PANEL}>
        <p className="text-gray-700 dark:text-slate-300">
          {filter === "all"
            ? "There are no badges yet."
            : `No badges for ${CATEGORIES[filter].label.toLowerCase()} yet.`}
        </p>
      </div>
    );
  }

  return (
    <>
      <BadgeSection title="Earned">
        {earned.map(({ badge, earnedAt }) => (
          <BadgeCard key={badge.id} badge={badge} isEarned earnedDate={earnedAt} onClick={() => onOpen(badge)} size="sm" />
        ))}
      </BadgeSection>
      <BadgeSection title="Started">
        {inProgress.map(({ badge, progressPercent }) => (
          <BadgeCard key={badge.id} badge={badge} isEarned={false} progress={progressPercent} onClick={() => onOpen(badge)} size="sm" />
        ))}
      </BadgeSection>
      <BadgeSection title="Not started">
        {locked.map((badge) => (
          <BadgeCard key={badge.id} badge={badge} isEarned={false} onClick={() => onOpen(badge)} size="sm" />
        ))}
      </BadgeSection>
    </>
  );
}

function BadgeBrowser({ data }: { data: BadgeData }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<BadgeDefinition | null>(null);

  return (
    <>
      <div role="region" aria-label="Badge category" tabIndex={0} className="mb-8 overflow-x-auto">
        <div className="flex min-w-max gap-2 p-1">
          <FilterButton selected={filter === "all"} onSelect={() => setFilter("all")}>
            All
          </FilterButton>
          {(Object.keys(CATEGORIES) as BadgeCategory[]).map((category) => (
            <FilterButton key={category} selected={filter === category} onSelect={() => setFilter(category)}>
              <Icon name={CATEGORIES[category].icon} className="h-4 w-4" />
              {CATEGORIES[category].label}
            </FilterButton>
          ))}
        </div>
      </div>
      <BadgeGroups data={data} filter={filter} onOpen={setOpen} />
      <Modal isOpen={open !== null} onClose={() => setOpen(null)} title={open?.name} size="sm">
        {open && <BadgeDetail badge={open} />}
      </Modal>
    </>
  );
}

export default function BadgesPage() {
  const [data, setData] = useState<BadgeData | null>(null);
  const [status, setStatus] = useState<"loading" | "failed" | "ready">("loading");

  const load = useCallback(async () => {
    setStatus("loading");
    const badges = await readBadges();
    setData(badges);
    setStatus(badges ? "ready" : "failed");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const total = data ? data.earned.length + data.inProgress.length + data.locked.length : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href="/rewards" className={LINK}>
        Back to rewards
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">Badges</h1>
      <p className="mb-6 mt-1 min-h-6 text-gray-600 dark:text-slate-400">
        {data && `${data.earned.length} of ${total} earned`}
      </p>
      {status === "loading" && (
        <p role="status" className="text-gray-600 dark:text-slate-400">
          Loading badges…
        </p>
      )}
      {status === "failed" && (
        <div role="alert" className={PANEL}>
          <p className="text-gray-700 dark:text-slate-300">We could not load your badges.</p>
          <button type="button" onClick={() => void load()} className={`mt-3 min-h-11 ${LINK}`}>
            Try again
          </button>
        </div>
      )}
      {status === "ready" && data && <BadgeBrowser data={data} />}
    </div>
  );
}
