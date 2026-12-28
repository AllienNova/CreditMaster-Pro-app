import Link from "next/link";
import Header from "@/components/ui/Header";
import Footer from "@/components/ui/Footer";

export interface ProductItem {
  title: string;
  body: string;
}

interface ProductPageProps {
  area: string;
  headline: string;
  intro: string;
  toolsHeading: string;
  tools: ProductItem[];
  stepsHeading: string;
  steps: ProductItem[];
  /** What the product does not do, said before anyone signs up. */
  limits: string[];
  closing: string;
  /** Extra section between the intro and the tools, for example a labelled sample. */
  children?: React.ReactNode;
}

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";
const HEADING =
  "text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl dark:text-white";

/** Shared layout of the public product pages (credit, money, investing, loans). */
export default function ProductPage({
  area,
  headline,
  intro,
  toolsHeading,
  tools,
  stepsHeading,
  steps,
  limits,
  closing,
  children,
}: ProductPageProps) {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-900">
      <Header />
      <main>
        <section className="px-6 pb-16 pt-32">
          <div className="mx-auto max-w-[980px]">
            <p className="mb-3 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              {area}
            </p>
            <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-gray-900 sm:text-5xl dark:text-white">
              {headline}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-gray-700 dark:text-slate-300">
              {intro}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/auth/signup"
                className={`rounded-lg bg-emerald-700 px-6 py-3 font-semibold text-white hover:bg-emerald-800 ${FOCUS}`}
              >
                Start free
              </Link>
              <a
                href="#features"
                className={`rounded-lg border border-gray-300 px-6 py-3 font-semibold text-gray-900 hover:bg-gray-50 dark:border-slate-600 dark:text-white dark:hover:bg-slate-800 ${FOCUS}`}
              >
                See the tools
              </a>
            </div>
          </div>
        </section>

        {children}

        <section id="features" className="scroll-mt-20 px-6 py-16">
          <div className="mx-auto max-w-[980px]">
            <h2 className={HEADING}>{toolsHeading}</h2>
            <dl className="mt-8 divide-y divide-gray-200 border-y border-gray-200 dark:divide-slate-700 dark:border-slate-700">
              {tools.map((tool) => (
                <div key={tool.title} className="grid gap-1 py-5 md:grid-cols-3 md:gap-8">
                  <dt className="font-semibold text-gray-900 dark:text-white">
                    {tool.title}
                  </dt>
                  <dd className="leading-relaxed text-gray-700 md:col-span-2 dark:text-slate-300">
                    {tool.body}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="bg-gray-50 px-6 py-16 dark:bg-slate-800/50">
          <div className="mx-auto max-w-[980px]">
            <h2 className={HEADING}>{stepsHeading}</h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {steps.map((step, index) => (
                <li key={step.title}>
                  <p className="font-semibold text-gray-900 dark:text-white">
                    {index + 1}. {step.title}
                  </p>
                  <p className="mt-2 leading-relaxed text-gray-700 dark:text-slate-300">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="px-6 py-16">
          <div className="mx-auto max-w-[980px]">
            <h2 className={HEADING}>What to know first</h2>
            <ul className="mt-6 max-w-2xl list-disc space-y-3 pl-5 leading-relaxed text-gray-700 dark:text-slate-300">
              {limits.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="on-dark bg-gray-900 px-6 py-16">
          <div className="mx-auto flex max-w-[980px] flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              {closing}
            </h2>
            <Link
              href="/auth/signup"
              className="shrink-0 rounded-lg bg-white px-6 py-3 font-semibold text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Create a free account
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
