"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BODY_CLASS,
  ErrorPanel,
  LoadingPanel,
  PANEL_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";
import type { ItemToCheck } from "@/lib/credit-repair/items-to-check";
import { BUREAU_NAMES } from "./bureau-names";

interface ItemsPayload {
  items: ItemToCheck[];
  accountsRead: number;
}

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; payload: ItemsPayload };

const LINK_CLASS =
  "font-medium text-emerald-700 underline hover:text-emerald-800";

export default function ItemsToCheck() {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/financial/disputes/ai-strategy");
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const body = (await response.json()) as { data: ItemsPayload };
      setState({ status: "ready", payload: body.data });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading") {
    return <LoadingPanel label="Loading the items on your reports" />;
  }
  if (state.status === "error") {
    return (
      <ErrorPanel
        message="The items on your credit reports could not be loaded."
        onRetry={() => void load()}
      />
    );
  }

  const { items, accountsRead } = state.payload;
  return (
    <section className={PANEL_CLASS} aria-labelledby="items-to-check">
      <h3 id="items-to-check" className={SUBHEADING_CLASS}>
        Items to check
      </h3>
      {items.length === 0 ? (
        <NothingToCheck hasAccounts={accountsRead > 0} />
      ) : (
        <>
          <p className={`mt-1 max-w-2xl ${BODY_CLASS}`}>
            Negative items on your stored reports. Compare each one with your
            own records, and dispute only what is wrong.
          </p>
          <ul className="mt-4 divide-y divide-gray-200 dark:divide-slate-700">
            {items.map((item) => (
              <CheckableItem key={item.id} item={item} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function NothingToCheck({ hasAccounts }: { hasAccounts: boolean }) {
  if (hasAccounts) {
    return (
      <p className={`mt-1 ${BODY_CLASS}`}>
        Your stored reports show no negative items.
      </p>
    );
  }
  return (
    <p className={`mt-1 ${BODY_CLASS}`}>
      You have no stored credit report yet.{" "}
      <Link href="/credit-reports" className={LINK_CLASS}>
        See your credit reports
      </Link>
    </p>
  );
}

function CheckableItem({ item }: { item: ItemToCheck }) {
  return (
    <li className="py-2">
      <details>
        <summary className="min-h-11 cursor-pointer py-2 text-gray-900 dark:text-white">
          <span className="font-medium">{item.description}</span>
          <span className={`ml-2 ${BODY_CLASS}`}>
            {BUREAU_NAMES[item.bureau]}
          </span>
        </summary>
        <ul className={`list-disc space-y-1 pb-2 pl-9 ${BODY_CLASS}`}>
          {item.questions.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ul>
      </details>
    </li>
  );
}
