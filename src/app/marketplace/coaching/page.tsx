"use client";

import Link from "next/link";
import ProviderDirectory from "@/components/marketplace/ProviderDirectory";
import { SECONDARY } from "@/components/marketplace/ui";

/** Coaching practices, from GET /api/marketplace/providers?category=coaching. */
export default function CoachingPage() {
  return (
    <ProviderDirectory
      category="coaching"
      title="Financial coaching"
      subtitle="Practices that offer coaching with a person"
      emptyTitle="No coaching practices are listed yet"
      emptyBody={
        <>
          <p className="mb-3">
            Until one joins, you can put your questions to the AI coach.
          </p>
          <Link href="/financial/coach" className={SECONDARY}>
            Open the coach
          </Link>
        </>
      }
    />
  );
}
