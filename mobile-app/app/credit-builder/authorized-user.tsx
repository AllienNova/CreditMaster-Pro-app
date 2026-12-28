/** What to check before someone adds you to their card. Nothing is saved. */

import React, { useState } from "react";
import {
  Body,
  BulletList,
  CheckRow,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";

const HOW_IT_WORKS = [
  "Someone you trust adds you to their credit card account.",
  "If the issuer reports it, the account can appear on your credit report.",
  "A well-kept account may help your credit. Late payments or a high balance on it may hurt.",
  "The account holder owes the bill, even for what you spend.",
];

const CHECKS = [
  "The account has no late payments",
  "The balance stays low compared with the limit",
  "The card issuer reports authorized users to the credit bureaus",
  "We agreed whether I will use the card, and who pays",
  "I know how to be removed from the account",
];

const HOW_TO_ASK = [
  "Say why you are asking, and that you do not need to hold the card.",
  "Offer to agree a spending limit in writing, even if it is zero.",
  "Agree on when you will be removed.",
  "Check your credit reports afterwards to see whether the account appears.",
];

export default function AuthorizedUserScreen() {
  const [confirmed, setConfirmed] = useState<readonly string[]>([]);
  const toggle = (item: string) =>
    setConfirmed(
      confirmed.includes(item)
        ? confirmed.filter((other) => other !== item)
        : [...confirmed, item],
    );

  return (
    <Screen header={<ScreenHeader title="Become an authorized user" />}>
      <Body>What to check before someone adds you to their card.</Body>
      <Section title="How it works">
        <BulletList items={HOW_IT_WORKS} />
      </Section>
      <Section title="Before you are added">
        <Note>
          {`${confirmed.length} of ${CHECKS.length} confirmed. This list is not saved.`}
        </Note>
        {CHECKS.map((item) => (
          <CheckRow
            key={item}
            label={item}
            checked={confirmed.includes(item)}
            onToggle={() => toggle(item)}
          />
        ))}
      </Section>
      <Section title="How to ask">
        <BulletList items={HOW_TO_ASK} />
      </Section>
      <Section title="Be careful with paid offers">
        <Body>
          Some companies sell access to a stranger's card account. It costs
          money, lenders may discount it, and you share personal details with
          people you do not know.
        </Body>
      </Section>
    </Screen>
  );
}
