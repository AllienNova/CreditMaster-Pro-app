import type { getServiceRoleClient } from "@/lib/supabase/service-role";
import { ensureDefaultPortfolio } from "../default-portfolio";
import { HoldingsTables } from "./helpers/holdings-tables";

const tables = new HoldingsTables();
const client = tables as unknown as ReturnType<typeof getServiceRoleClient>;

beforeEach(() => tables.reset());

it("makes one portfolio and reuses it", async () => {
  const first = await ensureDefaultPortfolio(client, "u1");
  expect(await ensureDefaultPortfolio(client, "u1")).toBe(first);
  expect(tables.portfolios).toHaveLength(1);
});

it("never hands over another person's portfolio", async () => {
  const theirs = await ensureDefaultPortfolio(client, "u1");
  expect(await ensureDefaultPortfolio(client, "u2")).not.toBe(theirs);
});

it("passes on a read failure", async () => {
  tables.failure = "database is down";
  await expect(ensureDefaultPortfolio(client, "u1")).rejects.toThrow(
    "database is down",
  );
});

it("passes on a failed insert", async () => {
  await expect(
    ensureDefaultPortfolio(client, null as unknown as string),
  ).rejects.toThrow('null value in column "user_id"');
});
