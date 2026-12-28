/**
 * A marketplace provider directory for one category, shared by the attorney,
 * coaching and credit repair pages.
 *
 * It shows only what a row can honestly say: a company's name, description and
 * website. Ratings, review counts, BBB grades and the "verified" flag are left
 * out because nothing in the product computes or checks them (see listings.ts).
 */
"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { fetchListings, type Listing } from "./listings";
import {
  CARD,
  EmptyCard,
  HEADING,
  LoadError,
  LoadingCards,
  MUTED,
  PageHeading,
  PRIMARY,
} from "./ui";

interface ProviderDirectoryProps {
  /** A value of marketplace_providers.category: "legal", "coaching", … */
  category: string;
  title: string;
  subtitle: string;
  emptyTitle: string;
  emptyBody: ReactNode;
  /** Our own guidance about the category, shown whoever is listed. */
  note?: ReactNode;
}

function ListingCard({ listing }: { listing: Listing }) {
  return (
    <li className={CARD}>
      <h2 className={HEADING}>{listing.name}</h2>
      {listing.description && (
        <p className={`mt-1 ${MUTED}`}>{listing.description}</p>
      )}
      {listing.website && (
        <a
          href={listing.website}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Visit their site: ${listing.name} (opens in a new tab)`}
          className={`mt-4 ${PRIMARY}`}
        >
          Visit their site
        </a>
      )}
    </li>
  );
}

export default function ProviderDirectory({
  category,
  title,
  subtitle,
  emptyTitle,
  emptyBody,
  note,
}: ProviderDirectoryProps) {
  /** null while loading. */
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setListings(null);
    setFailed(false);
    try {
      setListings(await fetchListings(category));
    } catch {
      setFailed(true);
    }
  }, [category]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-8">
      <PageHeading title={title}>{subtitle}</PageHeading>
      {note}
      {failed ? (
        <LoadError
          title="This directory is unavailable"
          message="We could not load the list, so we cannot say who is on it."
          onRetry={load}
        />
      ) : listings === null ? (
        <LoadingCards label="Loading the directory" />
      ) : listings.length === 0 ? (
        <EmptyCard title={emptyTitle}>{emptyBody}</EmptyCard>
      ) : (
        <>
          <p className={MUTED}>
            Descriptions come from the companies. Fynvita has not checked or
            endorsed them.
          </p>
          <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
