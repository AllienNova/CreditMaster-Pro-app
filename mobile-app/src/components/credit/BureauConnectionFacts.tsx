import React from "react";
import type { BureauConnection } from "../../services/api/credit";
import { bureauName, Fact, formatDate, Note, Section } from "./ScreenKit";

function describe(connection: BureauConnection): string {
  if (!connection.connected) return "Not connected";
  const lastRead = formatDate(connection.last_pull_date);
  return lastRead
    ? `Connected, last read ${lastRead}`
    : "Connected, not read yet";
}

export function BureauConnectionFacts({
  connections,
}: {
  connections: readonly BureauConnection[];
}) {
  return (
    <Section title="Credit bureaus">
      {connections.length === 0 ? (
        <Note>No credit bureau is connected.</Note>
      ) : null}
      {connections.map((connection) => (
        <Fact
          key={connection.bureau}
          label={bureauName(connection.bureau)}
          value={describe(connection)}
        />
      ))}
    </Section>
  );
}
