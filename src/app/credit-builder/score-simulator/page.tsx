/**
 * Score simulator (DEFAB-2 / ADR-0009). It shows no projected score: the old
 * point impacts were invented, and real ones differ per person. A per-user
 * estimate waits on the real-data rebuild (FR-605, ADR-0009 M6-5).
 */

import {
  BODY_CLASS,
  HEADING_CLASS,
  PageHeader,
  PANEL_CLASS,
} from "@/components/credit/ScreenParts";

const HABITS_THAT_HELP = [
  "Paying down credit card balances",
  "Making every payment on time",
  "Keeping older accounts open",
  "Applying for new credit only when needed",
];

const HABITS_THAT_HURT = [
  "Missing or making late payments",
  "Carrying balances close to your limits",
  "Closing your oldest accounts",
  "Opening several new accounts at once",
];

function HabitList({ title, habits }: { title: string; habits: readonly string[] }) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>{title}</h2>
      <ul className={`mt-3 list-disc space-y-2 pl-5 ${BODY_CLASS}`}>
        {habits.map((habit) => (
          <li key={habit}>{habit}</li>
        ))}
      </ul>
    </section>
  );
}

export default function ScoreSimulatorPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader
        title="Score simulator"
        back={{ href: "/credit-builder", label: "credit builder" }}
      >
        Which habits generally help or hurt your credit.
      </PageHeader>
      <section data-testid="simulator-unavailable" className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Score estimates are being updated</h2>
        <p className={`mt-2 ${BODY_CLASS}`}>
          We cannot estimate how a change would move your score yet. The effect
          differs from person to person and cannot be predicted exactly.
        </p>
      </section>
      <div
        data-testid="simulator-education"
        className="grid grid-cols-1 gap-6 md:grid-cols-2"
      >
        <HabitList title="What generally helps" habits={HABITS_THAT_HELP} />
        <HabitList title="What generally hurts" habits={HABITS_THAT_HURT} />
      </div>
      <p data-testid="simulator-disclaimer" className={BODY_CLASS}>
        General education only, not a prediction of your credit score.
      </p>
    </div>
  );
}
