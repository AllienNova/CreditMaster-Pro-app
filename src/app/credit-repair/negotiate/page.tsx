/**
 * Pay-for-Delete Negotiation Page
 *
 * AI-powered negotiation scripts for collection removal
 */

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import PayForDeleteNegotiator from "@/components/credit-repair/PayForDeleteNegotiator";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default function NegotiatePage() {
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => {
    const getUser = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        router.push("/auth/login");
        return;
      }

      setLoading(false);
    };

    getUser();
  }, [router, supabase.auth]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-slate-900">
        <p role="status" className="text-gray-600 dark:text-slate-300">
          Loading pay-for-delete...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6">
          <nav className="flex" aria-label="Breadcrumb">
            <ol className="flex items-center space-x-2 text-sm">
              <li>
                <Link
                  href="/credit-repair"
                  className="text-gray-500 hover:text-gray-700 dark:hover:text-slate-200 dark:text-slate-200"
                >
                  Credit Repair
                </Link>
              </li>
              <li>
                <span aria-hidden="true" className="text-gray-500">/</span>
              </li>
              <li>
                <span className="text-gray-900 dark:text-white font-medium">
                  Pay-for-Delete
                </span>
              </li>
            </ol>
          </nav>
        </div>

        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Pay-for-delete
          </h1>
          <p className="mt-2 max-w-2xl text-gray-600 dark:text-slate-300">
            Ask a collection agency to remove an item in exchange for payment. Agencies are not required to agree, so get any deal in writing first.
          </p>
        </div>

        <PayForDeleteNegotiator />
      </div>
    </div>
  );
}
