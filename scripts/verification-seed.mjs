#!/usr/bin/env node
/** Local-only fixtures; Auth contract: node_modules/@supabase/auth-js/src/GoTrueAdminApi.ts. */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { configure, health, localStatus, root, workdir, apiUrl } from './verification-env.mjs';

export const fixtures = JSON.parse(readFileSync(join(root, 'scripts/verification-fixtures.json'), 'utf8'));
const credentialsPath = join(workdir, 'fixture-credentials.json');
const options = { auth: { persistSession: false, autoRefreshToken: false } };

export function credentials() {
  if (!existsSync(credentialsPath)) throw new Error('Local fixture credentials are missing. Run npm run seed.');
  return JSON.parse(readFileSync(credentialsPath, 'utf8'));
}

export async function authenticatedClient(user) {
  const status = localStatus();
  const client = createClient(apiUrl, status.ANON_KEY, options);
  const { data, error } = await client.auth.signInWithPassword({ email: user.email, password: credentials().password });
  if (error || data.user?.id !== user.id || !data.session?.access_token) {
    throw new Error(`Local password sign-in failed for fixture role ${user.role} (${error?.code ?? 'identity mismatch'}).`);
  }
  const verified = await client.auth.getUser(data.session.access_token);
  if (verified.error || verified.data.user?.id !== user.id) throw new Error(`Server JWT verification failed for ${user.role}.`);
  return client;
}

export async function seed() {
  configure();
  await health();
  const status = localStatus();
  if (!existsSync(credentialsPath)) {
    writeFileSync(credentialsPath, JSON.stringify({ password: randomBytes(32).toString('base64url') }), { mode: 0o600, flag: 'wx' });
  }
  const admin = createClient(apiUrl, status.SERVICE_ROLE_KEY, options);
  for (const user of fixtures.users) {
    const current = await admin.auth.admin.getUserById(user.id);
    const attributes = { email: user.email, password: credentials().password, email_confirm: true };
    if (current.error && current.error.status !== 404) {
      throw new Error(`Cannot inspect fixture ${user.role} (${current.error.code ?? current.error.status}).`);
    }
    const result = current.data.user
      ? await admin.auth.admin.updateUserById(user.id, attributes)
      : await admin.auth.admin.createUser({ id: user.id, ...attributes });
    if (result.error || result.data.user?.id !== user.id) {
      throw new Error(`Cannot seed fixture ${user.role} (${result.error?.code ?? 'identity mismatch'}).`);
    }
    const profile = await admin.from('profiles').select('id').eq('id', user.id).single();
    if (profile.error) throw new Error(`Signup did not create the ${user.role} profile (${profile.error.code}).`);
  }
  const owner = fixtures.users.find(user => user.role === 'owner');
  for (const record of fixtures.records) {
    const { error } = await admin.from(record.table).upsert({ ...record.values, id: record.id, user_id: owner.id }, { onConflict: 'id' });
    if (error) throw new Error(`Seeding ${record.domain} failed (${error.code}): ${error.message}`);
  }
  console.log(JSON.stringify({ environment: 'fynvita-verification', seeded_users: fixtures.users.length, seeded_records: fixtures.records.length }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  seed().catch(error => { console.error(error.message); process.exitCode = 1; });
}
