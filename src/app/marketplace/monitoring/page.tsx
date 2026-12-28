/**
 * Credit monitoring: the scores and alerts recorded on the reader's account,
 * and monitoring services sold by outside providers.
 *
 * Each read has its own failure state, because "we could not check" and
 * "there is nothing" are different answers. Product ratings are not shown:
 * nothing in the product computes them (see components/marketplace/listings).
 */

"use client";

import { useState, useEffect, useCallback } from "react";

import {
  fetchListings,
  withSeller,
  type Listing,
} from "@/components/marketplace/listings";
import { LoadError, PageHeading } from "@/components/marketplace/ui";
import {
  PRICE_CADENCE,
  listFeatures,
  readBureaus,
} from "@/lib/marketplace/product-features";

type BureauKey = "experian" | "equifax" | "transunion";

const BUREAU_LABELS: Record<BureauKey, string> = {
  experian: "Experian",
  equifax: "Equifax",
  transunion: "TransUnion",
};

const MAX_SCORE = 850;

interface BureauScore {
  score: number;
  scoreDate?: string;
}

/** Mirrors CreditAlert in credit-monitoring-service.ts:44. */
interface CreditAlert {
  id: string;
  type: string;
  bureau?: string;
  title: string;
  message: string;
  severity: "low" | "medium" | "high" | "critical";
  read: boolean;
  createdAt: string;
}

/**
 * Mirrors MarketplaceProduct in marketplace-service.ts:13, reduced to what
 * this table shows. `features` is jsonb with NO fixed schema — the seeded rows
 * declare `disputes_per_month`, `bureaus`, `support`, `specialist`,
 * `ai_letters`, `templates` (migration 20251218000000:366-395). So there is
 * nothing to build a fixed Alerts/Identity/Score matrix out of: each product
 * gets whatever it actually declares, and "Not stated" where it declares
 * nothing.
 */
interface MonitoringService {
  id: string;
  name: string;
  description: string | null;
  price: number;
  priceType: string;
  providerId: string;
  bureaus: string[] | null;
  included: string[];
}

const SEVERITY_CLASSES: Record<string, string> = {
  critical: "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
  high: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  medium: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  low: "bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300",
};

function mapProductToService(
  product: Record<string, unknown>,
): MonitoringService {
  return {
    id: String(product.id ?? product.name ?? ""),
    name: String(product.name ?? ""),
    description:
      typeof product.description === "string" ? product.description : null,
    price: Number(product.price ?? 0),
    priceType: String(product.priceType ?? ""),
    providerId: String(product.providerId ?? ""),
    bureaus: readBureaus(product.features),
    included: listFeatures(product.features, { omit: ["bureaus"] }),
  };
}

function formatDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
}

export default function CreditMonitoringPage() {
  const [scores, setScores] = useState<Partial<Record<BureauKey, BureauScore>>>(
    {},
  );
  const [alerts, setAlerts] = useState<CreditAlert[]>([]);
  /**
   * Why this is separate from `alerts`.
   *
   * `body()` below returns null for a 403, for a 500 and for unparseable JSON
   * alike, so every one of them became `[]` and rendered as "No alerts on your
   * account." A user on a tier without credit monitoring was told their
   * identity was clear. That is a false reassurance about identity theft, and
   * it is the same distinction `identity-alerts-view` already draws for the
   * credit-freeze screen.
   */
  const [alertsState, setAlertsState] = useState<
    "ok" | "not-entitled" | "failed"
  >("ok");
  const [services, setServices] = useState<
    (MonitoringService & { seller: Listing })[]
  >([]);
  const [scoresFailed, setScoresFailed] = useState(false);
  const [servicesFailed, setServicesFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    const body = async (r: PromiseSettledResult<Response>) =>
      r.status === "fulfilled" && r.value.ok
        ? await r.value.json().catch(() => null)
        : null;

    const [scoresRes, alertsRes, productsRes, sellersRes] =
      await Promise.allSettled([
      fetch("/api/credit-monitoring/scores"),
      fetch("/api/credit-monitoring/alerts"),
      fetch("/api/marketplace/products?category=monitoring"),
        fetchListings("monitoring"),
    ]);
    const [scoresJson, alertsJson, productsJson] = await Promise.all([
      body(scoresRes),
      body(alertsRes),
      body(productsRes),
    ]);

    setScoresFailed(!scoresJson);
    setScores(
      (scoresJson?.data as Partial<Record<BureauKey, BureauScore>>) ?? {},
    );
    const alertsStatus =
      alertsRes.status === "fulfilled" ? alertsRes.value.status : 0;
    setAlertsState(
      alertsStatus === 403
        ? "not-entitled"
        : Array.isArray(alertsJson?.data)
          ? "ok"
          : "failed",
    );
    setAlerts(
      Array.isArray(alertsJson?.data) ? (alertsJson.data as CreditAlert[]) : [],
    );
    /* No fallback. An empty catalogue shows as empty. */
    const productRows = productsJson?.data;
    if (Array.isArray(productRows) && sellersRes.status === "fulfilled") {
      setServicesFailed(false);
      setServices(
        withSeller(
          (productRows as Record<string, unknown>[]).map(mapProductToService),
          sellersRes.value,
        ),
      );
    } else {
      setServicesFailed(true);
      setServices([]);
    }

    if (!scoresJson && !alertsJson && !productsJson) {
      setError("We could not load anything on this page. Please try again.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const bureaus = (Object.keys(BUREAU_LABELS) as BureauKey[]).filter(
    (key) => typeof scores[key]?.score === "number",
  );

  return (
    <div className="space-y-8">
      <PageHeading title="Credit monitoring">
        Scores and alerts already on your account. Fynvita is not connected to
        the credit bureaus, so it does not watch your reports for changes.
      </PageHeading>

      {error && (
        <LoadError
          title="Monitoring data is unavailable"
          message={error}
          onRetry={load}
        />
      )}

      {/* Scores */}
      <section aria-label="Your scores">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Your scores
        </h2>
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 bg-gray-200 dark:bg-slate-700 rounded-xl"
              />
            ))}
          </div>
        ) : scoresFailed ? (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-white p-6 text-sm text-gray-700 dark:border-amber-900 dark:bg-slate-800 dark:text-slate-200"
          >
            We could not load your scores. This does not mean you have none.
          </p>
        ) : bureaus.length === 0 ? (
          <div className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700">
            <p className="font-medium text-gray-900 dark:text-white mb-1">
              No score is recorded on your account
            </p>
            <p className="text-sm text-gray-600 dark:text-slate-300">
              Once a score is recorded on your account it appears here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {bureaus.map((key) => (
              <div
                key={key}
                className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700 text-center"
              >
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  {BUREAU_LABELS[key]}
                </p>
                <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">
                  {scores[key]?.score}
                </p>
                <div className="h-1.5 bg-gray-100 dark:bg-slate-700 rounded-full overflow-hidden mt-3">
                  <div
                    className="h-full bg-emerald-500 rounded-full"
                    style={{
                      width: `${Math.min(100, ((scores[key]?.score ?? 0) / MAX_SCORE) * 100)}%`,
                    }}
                  />
                </div>
                {scores[key]?.scoreDate && (
                  <p className="text-xs text-gray-500 dark:text-slate-400 mt-2">
                    Updated {formatDate(scores[key]?.scoreDate)}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Alerts */}
      <section aria-label="Alerts">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Alerts
        </h2>
        {alertsState === "not-entitled" ? (
          <div className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700">
            <p className="text-sm font-medium text-gray-900 dark:text-white">
              Credit alerts are not included on your plan
            </p>
            <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">
              This section shows bureau alerts once credit monitoring is active.
              It is not reporting that you have none.
            </p>
          </div>
        ) : alertsState === "failed" ? (
          <div
            role="alert"
            className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-red-200 dark:border-red-800"
          >
            <p className="text-sm text-red-800 dark:text-red-200">
              We could not load your alerts. This is not a report that you have
              none. Please try again in a moment.
            </p>
          </div>
        ) : alerts.length === 0 ? (
          <div className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700">
            <p className="text-sm text-gray-600 dark:text-slate-300">
              No alerts are recorded on your account.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {alerts.map((alert) => (
              <li
                key={alert.id}
                className="bg-white dark:bg-slate-800 rounded-xl p-4 border border-gray-200 dark:border-slate-700"
              >
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="font-medium text-gray-900 dark:text-white">
                    {alert.title}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full capitalize ${
                      SEVERITY_CLASSES[alert.severity] ?? SEVERITY_CLASSES.low
                    }`}
                  >
                    {alert.severity}
                  </span>
                  {alert.bureau && (
                    <span className="text-xs text-gray-500 dark:text-slate-400 capitalize">
                      {alert.bureau}
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-600 dark:text-slate-300">
                  {alert.message}
                </p>
                {alert.createdAt && (
                  <p className="text-xs text-gray-400 dark:text-slate-500 mt-1">
                    {formatDate(alert.createdAt)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Service comparison */}
      <section aria-label="Monitoring services">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Monitoring services
        </h2>
        {servicesFailed && !loading ? (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-white p-6 text-sm text-gray-700 dark:border-amber-900 dark:bg-slate-800 dark:text-slate-200"
          >
            We could not load monitoring services.
          </p>
        ) : services.length === 0 ? (
          <div className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700">
            <p className="text-sm text-gray-600 dark:text-slate-300">
              There are no monitoring products to compare right now.
            </p>
          </div>
        ) : (
          <div
            role="region"
            aria-label="Monitoring services compared"
            tabIndex={0}
            className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-x-auto"
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 dark:text-slate-400 border-b border-gray-100 dark:border-slate-700">
                  <th className="p-4 font-medium">Service</th>
                  <th className="p-4 font-medium">Price</th>
                  <th className="p-4 font-medium">Bureaus</th>
                  <th className="p-4 font-medium">Included</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                {services.map((service) => (
                  <tr key={service.id} className="align-top">
                    <td className="p-4 text-gray-900 dark:text-white">
                      <span className="font-medium">{service.name}</span>
                      <span className="block text-xs text-gray-600 dark:text-slate-300">
                        Sold by {service.seller.name}
                      </span>
                      {service.description && (
                        <span className="block text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                          {service.description}
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-gray-900 dark:text-white whitespace-nowrap">
                      ${service.price.toFixed(2)}
                      {PRICE_CADENCE[service.priceType] && (
                        <span className="text-xs text-gray-500 dark:text-slate-400">
                          {" "}
                          {PRICE_CADENCE[service.priceType]}
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-gray-900 dark:text-white">
                      {service.bureaus?.length ? (
                        service.bureaus.join(", ")
                      ) : (
                        <span className="text-gray-500 dark:text-slate-400">
                          Not stated
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-gray-900 dark:text-white">
                      {service.included.length > 0 ? (
                        <ul className="space-y-0.5">
                          {service.included.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-gray-500 dark:text-slate-400">
                          Not stated
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
