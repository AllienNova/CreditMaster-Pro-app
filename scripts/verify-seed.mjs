#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { health, localStatus, root, apiUrl } from './verification-env.mjs';
import { fixtures, authenticatedClient } from './verification-seed.mjs';

async function main() {
  await health();
  const clients = new Map();
  for (const user of fixtures.users) clients.set(user.role, await authenticatedClient(user));
  const anonymous = createClient(apiUrl, localStatus().ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const domains = [];
  for (const record of fixtures.records) {
    const owner = await clients.get('owner').from(record.table).select('id,user_id', { count: 'exact' }).eq('id', record.id);
    if (owner.error || owner.count !== 1 || owner.data[0]?.user_id !== fixtures.users.find(user => user.role === 'owner').id) {
      throw new Error(`Owner cannot read the ${record.domain} fixture (${owner.error?.code ?? 'count/ownership mismatch'}).`);
    }
    for (const [role, client] of [['other', clients.get('other')], ['anonymous', anonymous]]) {
      const result = await client.from(record.table).select('id').eq('id', record.id);
      // A permission denial or an empty result both deny access; transport/server failures do not prove isolation.
      if (result.error ? result.error.code !== '42501' : result.data.length !== 0) {
        throw new Error(`${role} access isolation failed for ${record.domain} (${result.error?.code ?? 'record visible'}).`);
      }
    }
    domains.push({ domain: record.domain, expected: 1, actual: owner.count, owner_read: 'passed', other_user_read: 'denied', anonymous_read: 'denied' });
  }
  const evidence = { captured_at: new Date().toISOString(), environment: 'fynvita-verification', authentication: 'password grant and server-verified JWT', users: fixtures.users.length, scope: 'Fixture ownership and SELECT isolation only; not a complete RLS or domain audit', domains };
  mkdirSync(join(root, 'docs/specs/evidence'), { recursive: true });
  writeFileSync(join(root, 'docs/specs/evidence/local-seed-verification.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
