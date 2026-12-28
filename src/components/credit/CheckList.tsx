/** A titled panel with a bulleted list, for plain guidance. */

import { BODY_CLASS, HEADING_CLASS, PANEL_CLASS } from "./ScreenParts";

interface CheckListProps {
  title: string;
  items: readonly string[];
}

export function CheckList({ title, items }: CheckListProps) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>{title}</h2>
      <ul className={`mt-3 list-disc space-y-2 pl-5 ${BODY_CLASS}`}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
