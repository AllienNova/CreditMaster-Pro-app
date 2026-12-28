"use client";

import { useState } from "react";
import Link from "next/link";
import { FAQ_TOPICS, searchFaqs } from "./faqs";

export default function HelpCenterPage() {
  const [query, setQuery] = useState("");
  const matches = searchFaqs(query);
  const topics = FAQ_TOPICS.map((topic) => ({
    ...topic,
    faqs: matches.filter((faq) => faq.category === topic.id),
  })).filter((topic) => topic.faqs.length > 0);

  return (
    <div className="max-w-3xl">
      <label
        htmlFor="help-search"
        className="block text-sm font-medium text-gray-900 dark:text-white"
      >
        Search help
      </label>
      <input
        id="help-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="mt-2 min-h-[44px] w-full rounded-lg border border-gray-400 bg-white px-4 text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 dark:border-slate-500 dark:bg-slate-800 dark:text-white"
      />
      <p role="status" className="sr-only">
        {query.trim() ? `${matches.length} answers found` : ""}
      </p>

      {topics.length === 0 ? (
        <p className="mt-10 text-gray-700 dark:text-slate-300">
          No answer matches that.{" "}
          <Link
            href="/help/contact"
            className="font-medium text-emerald-700 underline dark:text-emerald-400"
          >
            Ask us directly
          </Link>
        </p>
      ) : (
        topics.map((topic) => (
          <section key={topic.id} aria-labelledby={`topic-${topic.id}`} className="mt-10">
            <h2
              id={`topic-${topic.id}`}
              className="text-xl font-semibold text-gray-900 dark:text-white"
            >
              {topic.label}
            </h2>
            <div className="mt-3 divide-y divide-gray-200 border-y border-gray-200 dark:divide-slate-700 dark:border-slate-700">
              {topic.faqs.map((faq) => (
                <details key={faq.question} className="group">
                  <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium text-gray-900 hover:text-emerald-700 dark:text-white dark:hover:text-emerald-400 [&::-webkit-details-marker]:hidden">
                    {faq.question}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.5}
                      className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
                    </svg>
                  </summary>
                  <p className="pb-4 pr-9 text-gray-700 dark:text-slate-300">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
