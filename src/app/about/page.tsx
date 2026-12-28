/**
 * About Fynvita: what it is, how it treats people's data and what it does not
 * do. Every statement here has to be true of the product today.
 */
import Link from "next/link";
import type { Metadata } from "next";
import Header from "@/components/ui/Header";
import Footer from "@/components/ui/Footer";

const TITLE = "About | Fynvita";
const DESCRIPTION =
  "Fynvita is a self-service money app that keeps budgeting, credit education, investing, student loans and taxes in one place.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, type: "website" },
};

const HEADING =
  "text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl dark:text-white";
const BODY = "leading-relaxed text-gray-700 dark:text-slate-300";
const LINK =
  "font-medium text-emerald-700 underline dark:text-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";

const areas = [
  {
    href: "/financial-hub",
    name: "Money",
    body: "Budgets, spending, bills, goals and debt payoff.",
  },
  {
    href: "/credit",
    name: "Credit",
    body: "How to read your report, and draft letters you check and send yourself.",
  },
  {
    href: "/invest",
    name: "Investing",
    body: "Your portfolio, stock research and practice trading with simulated money.",
  },
  {
    href: "/loans",
    name: "Student loans",
    body: "Your loans side by side, with repayment and forgiveness options explained.",
  },
];

const principles = [
  {
    title: "You decide",
    body: "Fynvita drafts and explains. It does not send a letter, move money or place a real trade for you.",
  },
  {
    title: "AI can be wrong",
    body: "AI answers are a starting point. Check them before you act, and ask a professional when a lot is at stake.",
  },
  {
    title: "Your data stays yours",
    body: "We do not sell your personal information. You can export or delete your data from Settings.",
  },
  {
    title: "Bank access is read-only",
    body: "When you link an account, Fynvita can see balances and transactions. It cannot move your money.",
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-900">
      <Header />
      <main>
        <section className="px-6 pb-16 pt-32">
          <div className="mx-auto max-w-[980px]">
            <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-gray-900 sm:text-5xl dark:text-white">
              Your money decisions affect each other. See them together.
            </h1>
            <p className={`mt-5 max-w-2xl text-lg ${BODY}`}>
              A loan payment changes your budget. A card balance can affect your
              credit. Fynvita keeps these in one app, with an AI coach you can
              ask about any of them.
            </p>
          </div>
        </section>

        <section className="bg-gray-50 px-6 py-16 dark:bg-slate-800/50">
          <div className="mx-auto max-w-[980px]">
            <h2 className={HEADING}>What it covers</h2>
            <ul className="mt-8 divide-y divide-gray-200 border-y border-gray-200 dark:divide-slate-700 dark:border-slate-700">
              {areas.map((area) => (
                <li
                  key={area.href}
                  className="grid gap-1 py-5 md:grid-cols-3 md:gap-8"
                >
                  <Link href={area.href} className={LINK}>
                    {area.name}
                  </Link>
                  <p className={`md:col-span-2 ${BODY}`}>{area.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="px-6 py-16">
          <div className="mx-auto max-w-[980px]">
            <h2 className={HEADING}>How we work</h2>
            <div className="mt-8 grid gap-8 md:grid-cols-2">
              {principles.map((principle) => (
                <div key={principle.title}>
                  <h3 className="font-semibold text-gray-900 dark:text-white">
                    {principle.title}
                  </h3>
                  <p className={`mt-2 ${BODY}`}>{principle.body}</p>
                </div>
              ))}
            </div>
            <p className={`mt-8 max-w-2xl ${BODY}`}>
              Fynvita is not a credit repair organization, an investment adviser
              or a tax preparer. Read the{" "}
              <Link href="/privacy-policy" className={LINK}>
                privacy policy
              </Link>{" "}
              and the{" "}
              <Link href="/terms" className={LINK}>
                terms
              </Link>
              .
            </p>
          </div>
        </section>

        <section className="on-dark bg-gray-900 px-6 py-16">
          <div className="mx-auto flex max-w-[980px] flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Start on the free plan.
            </h2>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/auth/signup"
                className="rounded-lg bg-emerald-700 px-6 py-3 font-semibold text-white hover:bg-emerald-800"
              >
                Start free
              </Link>
              <Link
                href="/pricing"
                className="rounded-lg border border-gray-500 px-6 py-3 font-semibold text-white hover:bg-gray-800"
              >
                See pricing
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
