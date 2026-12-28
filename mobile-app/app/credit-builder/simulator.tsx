/**
 * What tends to move a score. No estimate is shown: nothing here can work one
 * out for a particular person.
 */

import React from "react";
import { View } from "react-native";
import {
  Body,
  BulletList,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";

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

export default function SimulatorScreen() {
  return (
    <Screen header={<ScreenHeader title="Score simulator" />}>
      <View testID="simulator-unavailable">
        <Section title="No estimate yet">
          <Body>
            We cannot estimate how a change would move your score yet. The
            effect differs from person to person and cannot be predicted
            exactly.
          </Body>
        </Section>
      </View>
      <View testID="simulator-education">
        <Section title="What generally helps">
          <BulletList items={HABITS_THAT_HELP} />
        </Section>
        <Section title="What generally hurts">
          <BulletList items={HABITS_THAT_HURT} />
        </Section>
      </View>
      <View testID="simulator-disclaimer">
        <Note>
          General education only, not a prediction of your credit score.
        </Note>
      </View>
    </Screen>
  );
}
