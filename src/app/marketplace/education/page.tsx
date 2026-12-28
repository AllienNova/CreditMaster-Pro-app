/**
 * Courses sold by outside providers, from
 * GET /api/marketplace/products?category=education.
 *
 * There is no enrolment or progress in the product, so none is shown. Ratings
 * are not shown either: nothing computes them (see marketplace/listings).
 */

"use client";

import { useState, useEffect, useCallback } from "react";

import {
  fetchListings,
  withSeller,
  type Listing,
} from "@/components/marketplace/listings";
import {
  EmptyCard,
  LoadError,
  LoadingCards,
  PageHeading,
} from "@/components/marketplace/ui";
import {
  PRICE_CADENCE,
  listFeatures,
} from "@/lib/marketplace/product-features";

/** Mirrors MarketplaceProduct in marketplace-service.ts:13. */
interface EducationProduct {
  id: string;
  name: string;
  description: string | null;
  price: number;
  priceType: string;
  providerId: string;
  included: string[];
}

function mapProduct(product: Record<string, unknown>): EducationProduct {
  return {
    id: String(product.id ?? product.name ?? ""),
    name: String(product.name ?? ""),
    description:
      typeof product.description === "string" ? product.description : null,
    price: Number(product.price ?? 0),
    priceType: String(product.priceType ?? ""),
    providerId: String(product.providerId ?? ""),
    included: listFeatures(product.features),
  };
}

export default function EducationPage() {
  const [courses, setCourses] = useState<
    (EducationProduct & { seller: Listing })[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, sellers] = await Promise.all([
        fetch("/api/marketplace/products?category=education"),
        fetchListings("education"),
      ]);
      const json = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(json?.data)) {
        throw new Error("Courses could not be read");
      }
      const products = (json.data as Record<string, unknown>[]).map(mapProduct);
      setCourses(withSeller(products, sellers));
    } catch {
      setCourses([]);
      setError("We could not load the course list. Please try again.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-8">
      <PageHeading title="Courses">
        Credit and money courses sold by outside providers. Fynvita has not
        checked them.
      </PageHeading>

      {error && (
        <LoadError
          title="The course list is unavailable"
          message={error}
          onRetry={load}
        />
      )}

      {loading ? (
        <LoadingCards label="Loading courses" />
      ) : courses.length === 0 ? (
        !error && (
          <EmptyCard title="No courses are listed yet">
            When a provider lists a course, it appears here.
          </EmptyCard>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {courses.map((course) => (
            <article
              key={course.id}
              className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700 flex flex-col"
            >
              <h2 className="font-semibold text-gray-900 dark:text-white">
                {course.name}
              </h2>
              <p className="text-sm text-gray-600 dark:text-slate-300">
                Sold by {course.seller.name}
              </p>
              {course.description && (
                <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">
                  {course.description}
                </p>
              )}

              <div className="flex items-baseline gap-2 mt-4">
                <span className="text-xl font-bold text-gray-900 dark:text-white">
                  ${course.price.toFixed(2)}
                </span>
                {PRICE_CADENCE[course.priceType] && (
                  <span className="text-xs text-gray-500 dark:text-slate-400">
                    {PRICE_CADENCE[course.priceType]}
                  </span>
                )}
              </div>


              {course.included.length > 0 && (
                <ul className="text-sm text-gray-600 dark:text-slate-300 space-y-1 mt-4">
                  {course.included.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}

      <section className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700">
        <h2 className="font-medium text-gray-900 dark:text-white mb-1">
          Fynvita guides
        </h2>
        <p className="text-sm text-gray-600 dark:text-slate-300">
          Fynvita has not published its own guides yet.
        </p>
      </section>
    </div>
  );
}
