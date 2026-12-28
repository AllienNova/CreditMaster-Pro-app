"use client";

/**
 * Authorized-user tradelines for sale.
 *
 * The table's `estimated_score_impact` column and the API's `valueScore` are
 * not shown. Nobody can say in advance what an account will do to a score, and
 * a sum of those figures was once presented as "Estimated New Score".
 */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  fetchListings,
  withSeller,
  type Listing,
} from "@/components/marketplace/listings";
import {
  CARD,
  EmptyCard,
  HEADING,
  INPUT,
  LABEL,
  LoadError,
  LoadingCards,
  MUTED,
  PageHeading,
} from "@/components/marketplace/ui";
import { formatMonths } from "@/components/marketplace/loan-math";

interface Tradeline {
  id: string;
  providerId: string;
  creditLimit: number;
  ageMonths: number;
  utilization: number;
  price: number;
  bureausReporting: string[];
  available: boolean;
}

type ListedTradeline = Tradeline & { seller: Listing };

const SORTS = {
  price: { label: "Lowest price", by: (a: Tradeline, b: Tradeline) => a.price - b.price },
  age: { label: "Oldest account", by: (a: Tradeline, b: Tradeline) => b.ageMonths - a.ageMonths },
  limit: { label: "Highest limit", by: (a: Tradeline, b: Tradeline) => b.creditLimit - a.creditLimit },
};
type SortKey = keyof typeof SORTS;

const LIMIT_OPTIONS: [string, string][] = [
  ["0", "Any"],
  ["5000", "$5,000 or more"],
  ["10000", "$10,000 or more"],
  ["25000", "$25,000 or more"],
];
const AGE_OPTIONS: [string, string][] = [
  ["0", "Any"],
  ["24", "2 years or more"],
  ["60", "5 years or more"],
  ["120", "10 years or more"],
];

async function fetchTradelines(): Promise<ListedTradeline[]> {
  const [res, sellers] = await Promise.all([
    fetch("/api/marketplace/tradelines"),
    fetchListings("tradeline"),
  ]);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !Array.isArray(json.data)) {
    throw new Error("Tradelines could not be read");
  }
  return withSeller(json.data as Tradeline[], sellers);
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

function TradelineCard({ tradeline }: { tradeline: ListedTradeline }) {
  const facts: [string, string][] = [
    ["Price", `$${tradeline.price.toLocaleString()}`],
    ["Credit limit", `$${tradeline.creditLimit.toLocaleString()}`],
    ["Account age", formatMonths(tradeline.ageMonths)],
    ["Utilization", `${tradeline.utilization}%`],
    ["Seller says it reports to", tradeline.bureausReporting.join(", ") || "Not stated"],
  ];
  return (
    <li className={CARD}>
      <h3 className="font-semibold text-gray-900 dark:text-white">
        {tradeline.seller.name}
      </h3>
      {!tradeline.available && <p className={MUTED}>Sold out</p>}
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-gray-600 dark:text-slate-300">{label}</dt>
            <dd className="font-medium text-gray-900 dark:text-white">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {tradeline.seller.website && (
        <a
          href={tradeline.seller.website}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Visit the seller: ${tradeline.seller.name} (opens in a new tab)`}
          className="mt-4 inline-block text-sm font-medium text-emerald-700 underline"
        >
          Visit the seller
        </a>
      )}
    </li>
  );
}

function Results({ tradelines }: { tradelines: ListedTradeline[] }) {
  const [sort, setSort] = useState<SortKey>("price");
  const [minLimit, setMinLimit] = useState("0");
  const [minAge, setMinAge] = useState("0");
  const visible = useMemo(
    () =>
      tradelines
        .filter(
          (t) =>
            t.creditLimit >= Number(minLimit) && t.ageMonths >= Number(minAge),
        )
        .sort(SORTS[sort].by),
    [tradelines, minLimit, minAge, sort],
  );

  return (
    <>
      <section aria-labelledby="tradeline-filters" className={CARD}>
        <h2 id="tradeline-filters" className={`mb-4 ${HEADING}`}>
          Filters
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SelectField label="Sort by" value={sort} onChange={(v) => setSort(v as SortKey)} options={Object.entries(SORTS).map(([key, s]) => [key, s.label])} />
          <SelectField label="Credit limit" value={minLimit} onChange={setMinLimit} options={LIMIT_OPTIONS} />
          <SelectField label="Account age" value={minAge} onChange={setMinAge} options={AGE_OPTIONS} />
        </div>
      </section>
      <section aria-labelledby="tradeline-list">
        <h2 id="tradeline-list" className={HEADING}>
          Listings
        </h2>
        <p role="status" className={`mb-4 mt-1 ${MUTED}`}>
          {visible.length === 0
            ? "No tradelines match your filters"
            : `Showing ${visible.length} tradeline${visible.length === 1 ? "" : "s"}`}
        </p>
        <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {visible.map((t) => (
            <TradelineCard key={t.id} tradeline={t} />
          ))}
        </ul>
      </section>
    </>
  );
}

export default function TradelinesPage() {
  /** null while loading. */
  const [tradelines, setTradelines] = useState<ListedTradeline[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setTradelines(null);
    setFailed(false);
    try {
      setTradelines(await fetchTradelines());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-8">
      <PageHeading title="Tradelines">
        A tradeline here is a paid place as an authorized user on someone
        else&apos;s credit card.
      </PageHeading>

      <section aria-labelledby="tradeline-weigh" className={CARD}>
        <h2 id="tradeline-weigh" className={HEADING}>
          Weigh this up first
        </h2>
        <ul className={`mt-3 list-disc space-y-1 pl-5 ${MUTED}`}>
          <li>
            Nobody can tell you in advance what it would do to your score. It
            may do nothing.
          </li>
          <li>
            If the card holder pays late or runs up the balance, that may show
            on your report too.
          </li>
          <li>
            Fynvita does not sell these accounts and has not checked the
            sellers. Think hard before giving one your Social Security
            number.
          </li>
        </ul>
      </section>

      {failed ? (
        <LoadError
          title="Couldn't load tradelines. Please try again."
          message="We cannot say what is on offer until the list loads."
          onRetry={load}
        />
      ) : tradelines === null ? (
        <LoadingCards label="Loading tradelines" />
      ) : tradelines.length === 0 ? (
        <EmptyCard title="No tradelines are listed yet">
          When a seller joins the marketplace, its accounts appear here.
        </EmptyCard>
      ) : (
        <Results tradelines={tradelines} />
      )}
    </div>
  );
}
