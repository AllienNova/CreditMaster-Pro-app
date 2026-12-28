import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { CARD, PRIMARY_BUTTON } from "@/components/onboarding/step-styles";

const FEATURES = [
  {
    icon: "document-text",
    title: "Understand your credit report",
    description:
      "Learn what to look for in your own copy, and which items are worth checking.",
  },
  {
    icon: "envelope",
    title: "Draft dispute letters",
    description:
      "Write a letter about an item you believe is wrong. You review it and send it yourself.",
  },
  {
    icon: "banknotes",
    title: "See your money in one place",
    description:
      "Link a bank account to track spending, bills and savings.",
  },
  {
    icon: "target",
    title: "Work from a plan",
    description: "Pick your goals and get a short list of steps for each one.",
  },
];

const STEPS = [
  { title: "Profile", description: "Your name, phone and date of birth" },
  { title: "Goals", description: "What you want to work on" },
  { title: "Connect", description: "Link a bank or add a payday (optional)" },
  { title: "Finish", description: "Your first steps" },
];

export default function OnboardingWelcomePage() {
  return (
    <div>
      <div className="mb-12 text-center">
        <h1 className="mb-4 text-4xl font-bold text-gray-900 md:text-5xl dark:text-white">
          Welcome to Fynvita
        </h1>
        <p className="mx-auto mb-6 max-w-2xl text-xl text-gray-600 dark:text-slate-300">
          Set up your account in four short steps. You can skip any of them and
          come back later.
        </p>
        <Link href="/onboarding/profile" className={PRIMARY_BUTTON}>
          Start setup
        </Link>
      </div>

      <section aria-labelledby="setup-steps" className={`${CARD} mb-12`}>
        <h2
          id="setup-steps"
          className="mb-6 text-xl font-semibold text-gray-900 dark:text-white"
        >
          What you&apos;ll do
        </h2>
        <ol className="grid gap-6 md:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white"
              >
                {i + 1}
              </span>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white">
                  {step.title}
                </h3>
                <p className="text-sm text-gray-600 dark:text-slate-300">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="setup-features">
        <h2
          id="setup-features"
          className="mb-6 text-xl font-semibold text-gray-900 dark:text-white"
        >
          What you can do here
        </h2>
        <ul className="grid gap-6 md:grid-cols-2">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="flex items-start gap-4">
              <Icon
                name={feature.icon}
                className="h-6 w-6 shrink-0 text-emerald-600"
              />
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white">
                  {feature.title}
                </h3>
                <p className="text-gray-600 dark:text-slate-300">
                  {feature.description}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-12 text-sm text-gray-600 dark:text-slate-300">
        Bank links are read-only. No payment card is needed to start. Read our{" "}
        <Link
          href="/privacy-policy"
          className="underline underline-offset-2 hover:text-gray-900 dark:hover:text-white"
        >
          privacy policy
        </Link>
        .
      </p>
    </div>
  );
}
