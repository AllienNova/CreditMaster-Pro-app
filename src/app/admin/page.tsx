"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AdminHeader,
  Badge,
  CARD,
  LoadFailed,
  LoadingNotice,
  MUTED,
  PRIMARY_BUTTON,
  StatCard,
  TEXT_LINK,
  formatUtc,
  type Tone,
} from "@/components/admin/AdminUI";
import type {
  ServiceHealth,
  ServiceStatus,
} from "@/lib/monitoring/service-probes";

interface Metrics {
  totalUsers: number;
  newUsers: number;
  totalDisputes: number;
  successfulDisputes: number;
  activeSubscriptions: number;
  mrr: number;
}

interface AuditEvent {
  id: string;
  action: string | null;
  created_at: string;
  profiles: { email: string | null } | null;
}

/** Each part loads by itself: one failure must not blank the others. */
type Part<T> = "loading" | "failed" | T;

const STATUS_TONES: Record<ServiceStatus, Tone> = {
  healthy: "good",
  degraded: "warn",
  down: "bad",
  unknown: "plain",
};

const count = (value: number): string => value.toLocaleString("en-US");
const usd = (value: number): string =>
  value.toLocaleString("en-US", { style: "currency", currency: "USD" });

function Stats({ metrics }: { metrics: Metrics }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Users"
        value={count(metrics.totalUsers)}
        note={`${count(metrics.newUsers)} joined in the last 30 days`}
      />
      <StatCard
        label="Active subscriptions"
        value={count(metrics.activeSubscriptions)}
      />
      <StatCard
        label="Monthly value at list price"
        value={usd(metrics.mrr)}
        note="Not money received"
      />
      <StatCard
        label="Disputes"
        value={count(metrics.totalDisputes)}
        note={`${count(metrics.successfulDisputes)} resolved`}
      />
    </div>
  );
}

function Panel({
  title,
  href,
  linkText,
  children,
}: {
  title: string;
  href: string;
  linkText: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`${CARD} p-4`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          {title}
        </h2>
        <Link href={href} className={TEXT_LINK}>
          {linkText}
        </Link>
      </div>
      {children}
    </section>
  );
}

function Activity({ events }: { events: AuditEvent[] }) {
  if (events.length === 0) {
    return <p className={MUTED}>No events have been recorded.</p>;
  }
  return (
    <ul className="divide-y divide-gray-100 dark:divide-slate-700">
      {events.map((event) => (
        <li key={event.id} className="py-3 text-sm">
          <p className="break-words font-medium text-gray-900 dark:text-white">
            {event.action ?? "Action not recorded"}
          </p>
          <p className={`break-words ${MUTED}`}>
            {event.profiles?.email ?? "No user recorded"},{" "}
            {formatUtc(event.created_at)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Services({ services }: { services: ServiceHealth[] }) {
  return (
    <ul className="divide-y divide-gray-100 dark:divide-slate-700">
      {services.map((service) => (
        <li
          key={service.service}
          className="flex items-center justify-between gap-3 py-3 text-sm"
        >
          <span className="text-gray-900 dark:text-white">
            {service.service}
          </span>
          <Badge value={service.status} tone={STATUS_TONES[service.status]} />
        </li>
      ))}
    </ul>
  );
}

export default function AdminDashboardPage() {
  const [metrics, setMetrics] = useState<Part<Metrics>>("loading");
  const [events, setEvents] = useState<Part<AuditEvent[]>>("loading");
  const [services, setServices] = useState<Part<ServiceHealth[]>>("loading");

  const loadMetrics = useCallback(async () => {
    setMetrics("loading");
    try {
      const response = await fetch("/api/admin/metrics?period=30d", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { metrics: Metrics };
      setMetrics(body.metrics);
    } catch {
      setMetrics("failed");
    }
  }, []);

  const loadEvents = useCallback(async () => {
    setEvents("loading");
    try {
      const response = await fetch("/api/admin/audit?limit=5", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { logs: AuditEvent[] };
      setEvents(body.logs);
    } catch {
      setEvents("failed");
    }
  }, []);

  const loadHealth = useCallback(async () => {
    setServices("loading");
    try {
      const response = await fetch("/api/admin/health", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { services: ServiceHealth[] };
      setServices(body.services);
    } catch {
      setServices("failed");
    }
  }, []);

  const loadAll = useCallback(() => {
    void loadMetrics();
    void loadEvents();
    void loadHealth();
  }, [loadMetrics, loadEvents, loadHealth]);

  useEffect(loadAll, [loadAll]);

  return (
    <div>
      <AdminHeader title="Admin dashboard">
        <button type="button" onClick={loadAll} className={PRIMARY_BUTTON}>
          Refresh
        </button>
      </AdminHeader>

      {metrics === "failed" ? (
        <LoadFailed
          message="We could not load the totals."
          onRetry={() => void loadMetrics()}
        />
      ) : metrics === "loading" ? (
        <LoadingNotice label="Loading totals…" />
      ) : (
        <Stats metrics={metrics} />
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Panel
          title="Recent activity"
          href="/admin/audit"
          linkText="View audit trail"
        >
          {events === "failed" ? (
            <LoadFailed
              message="We could not load recent activity."
              onRetry={() => void loadEvents()}
            />
          ) : events === "loading" ? (
            <LoadingNotice label="Loading activity…" />
          ) : (
            <Activity events={events} />
          )}
        </Panel>
        <Panel
          title="Services"
          href="/admin/health"
          linkText="View system health"
        >
          {services === "failed" ? (
            <LoadFailed
              message="We could not check the services."
              onRetry={() => void loadHealth()}
            />
          ) : services === "loading" ? (
            <LoadingNotice label="Checking services…" />
          ) : (
            <Services services={services} />
          )}
        </Panel>
      </div>
    </div>
  );
}
