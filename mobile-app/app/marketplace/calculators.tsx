/** Calculators. Everything is worked out on the phone from typed-in figures. */
import React, { useState } from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { Calculator } from "../../src/components/marketplace/Calculator";
import {
  CALCULATORS,
  type CalculatorId,
} from "../../src/components/marketplace/calculator-specs";
import { SOURCES } from "../../src/components/marketplace/sources";
import {
  Body,
  Chips,
  Page,
  WebLink,
} from "../../src/components/marketplace/ui";

const IDS = Object.keys(CALCULATORS) as CalculatorId[];

export default function CalculatorsScreen() {
  const [selected, setSelected] = useState<CalculatorId>("loan");

  return (
    <Page header={<ScreenHeader title="Calculators" />}>
      <Body>
        Type in your own figures. Fynvita does not save them or send them
        anywhere.
      </Body>
      <Chips
        label="Choose a calculator"
        options={IDS.map((id) => ({ id, label: CALCULATORS[id].title }))}
        selected={selected}
        onSelect={setSelected}
      />
      {/* Keyed, so one calculator's figures never carry into another. */}
      <Calculator key={selected} spec={CALCULATORS[selected]} />
      {selected === "utilization" ? (
        <WebLink url={SOURCES.cfpbGoodScore} label="Read the CFPB guidance" />
      ) : null}
    </Page>
  );
}
