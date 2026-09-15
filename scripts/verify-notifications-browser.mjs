import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { apiUrl, localStatus, root, workdir } from './verification-env.mjs';
import { credentials, fixtures } from './verification-seed.mjs';
import { assertRuntimeProvenance } from './verification-provenance.mjs';

const baseUrl = 'http://127.0.0.1:3100';
const evidence = join(root, 'docs/specs/evidence');
const report = { startedAt: new Date().toISOString(), status: 'running', checks: [] };
const record = (name, details = {}) => report.checks.push({ name, status: 'passed', ...details });
const runtimeOptions = { projectRoot: root, mode: 'web', registryDirectory: workdir, baseUrl };
const owner = fixtures.users.find((user) => user.email === 'dogios@fynvita.test');
const other = fixtures.users.find((user) => user.email === 'verification-other@fynvita.test');
assert(owner && other, 'Both local fixture owners must exist');
const status = localStatus();
const database = createClient(apiUrl, status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const tag = `Notification verification ${randomUUID()}`;
const ownerRows = Array.from({ length: 61 }, (_, index) => ({
  id: randomUUID(), user_id: owner.id, type: 'system', title: `${tag} ${index + 1}`,
  message: 'Local persistence and ownership verification.', read: false,
  created_at: new Date(Date.now() + index * 1000).toISOString(),
}));
const otherRow = { ...ownerRows[0], id: randomUUID(), user_id: other.id, title: `${tag} other owner` };
const ids = [...ownerRows, otherRow].map((row) => row.id);
let browser;
let originalRows = [];
let seeded = false;
const query = async (operation) => {
  const { data, error } = await operation;
  assert.equal(error, null, error?.message);
  return data;
};
const readRow = (id) => query(database.from('notifications').select('id,user_id,read').eq('id', id).maybeSingle());
const unreadCount = async () => {
  const { count, error } = await database.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', owner.id).eq('read', false);
  assert.equal(error, null, error?.message);
  return count;
};
try {
  await mkdir(evidence, { recursive: true });
  const proof = await assertRuntimeProvenance(runtimeOptions);
  report.runtime = { runId: proof.runId, sourceDigest: proof.sourceDigest, baseUrl };
  originalRows = await query(database.from('notifications').select('id,read').eq('user_id', owner.id));
  await query(database.from('notifications').insert([...ownerRows, otherRow]).select('id'));
  seeded = true;
  const initialUnread = await unreadCount();
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route('**/auth/v1/**', async (route) => {
    if (new URL(route.request().url()).origin !== new URL(apiUrl).origin) return route.abort('blockedbyclient');
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(`${baseUrl}/auth/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[type="password"]', { state: 'visible', timeout: 60000 });
  await page.fill('input[type="email"], input[placeholder*="@"]', owner.email);
  await page.fill('input[type="password"]', credentials().password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await page.waitForURL((url) => !url.pathname.startsWith('/auth/login'), { timeout: 30000 });
      break;
    } catch (error) {
      if (attempt === 1) throw error;
      await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    }
  }
  const cookies = await context.cookies();
  const verifiedClient = createServerClient(apiUrl, status.ANON_KEY, {
    cookies: { getAll: () => cookies, setAll: () => { throw new Error('Browser session changed during identity verification'); } },
  });
  const { data: identity, error: identityError } = await verifiedClient.auth.getUser();
  assert.equal(identityError, null, identityError?.message);
  assert.equal(identity.user?.id, owner.id);
  assert.equal(identity.user?.email, owner.email);
  record('Real browser login verified by local Supabase');
  await page.goto(`${baseUrl}/dashboard/notifications`, { waitUntil: 'domcontentloaded' });
  await page.getByText(`${initialUnread} unread`, { exact: true }).waitFor();
  const initialResponse = await context.request.get(`${baseUrl}/api/notifications`);
  assert.equal(initialResponse.status(), 200);
  const initial = await initialResponse.json();
  assert.equal(initial.notifications.length, 50);
  assert.equal(initial.unreadCount, initialUnread);
  assert(initial.notifications.every((row) => row.userId === owner.id));
  record('Owner-scoped first page reports total unread count beyond 50 rows', { pageSize: initial.notifications.length, unreadCount: initialUnread });
  await page.screenshot({ path: join(evidence, 'verification-notifications-before.png'), fullPage: true });
  const marked = ownerRows.at(-1);
  const deleted = ownerRows.at(-2);
  const item = (row) => page.getByRole('button', { name: new RegExp(`^${row.title}`) }).locator('..');
  await item(marked).getByRole('button', { name: 'Mark as read', exact: true }).click();
  await page.getByText(`${initialUnread - 1} unread`, { exact: true }).waitFor();
  assert.equal((await readRow(marked.id)).read, true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText(`${initialUnread - 1} unread`, { exact: true }).waitFor();
  assert.equal(await item(marked).getByRole('button', { name: 'Mark as read', exact: true }).count(), 0);
  record('Single mark-as-read persists through database and browser reload');
  await item(deleted).getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByText(`${initialUnread - 2} unread`, { exact: true }).waitFor();
  assert.equal(await readRow(deleted.id), null);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText(`${initialUnread - 2} unread`, { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: new RegExp(`^${deleted.title}`) }).count(), 0);
  record('Delete persists through database and browser reload');
  for (const method of ['patch', 'delete']) {
    const response = method === 'patch'
      ? await context.request.patch(`${baseUrl}/api/notifications`, { data: { notificationId: otherRow.id, action: 'mark_read' } })
        : await context.request.delete(`${baseUrl}/api/notifications?notificationId=${otherRow.id}`);
    assert.equal(response.status(), 404, `${method} must conceal another owner's notification`);
    assert.equal((await response.json()).error, 'Notification not found');
    const unchanged = await readRow(otherRow.id);
    assert.equal(unchanged.user_id, other.id);
    assert.equal(unchanged.read, false);
    record(`Cross-owner ${method} rejected with 404 and row unchanged`);
  }
  await page.getByRole('button', { name: /Mark all as read/i }).click();
  await page.getByRole('button', { name: /Mark all as read/i }).waitFor({ state: 'hidden' });
  assert.equal(await unreadCount(), 0);
  assert.equal((await readRow(ownerRows[0].id)).read, true, 'A notification outside the first page must be marked read');
  assert.equal((await readRow(otherRow.id)).read, false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('combobox').waitFor();
  assert.equal(await page.getByText(/^[0-9]+ unread$/).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Mark as read', exact: true }).count(), 0);
  record('Mark-all persists beyond first page without modifying another owner');
  await page.screenshot({ path: join(evidence, 'verification-notifications-after.png'), fullPage: true });
  await assertRuntimeProvenance({ ...runtimeOptions, expectedRunId: proof.runId });
  record('Runtime source and instance unchanged throughout verification');
  report.status = 'passed';
} catch (error) {
  report.status = 'failed';
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  try {
    if (seeded) {
      await query(database.from('notifications').delete().in('id', ids).select('id'));
      for (const read of [true, false]) {
        const restoreIds = originalRows.filter((row) => row.read === read).map((row) => row.id);
        if (restoreIds.length) await query(database.from('notifications').update({ read }).eq('user_id', owner.id).in('id', restoreIds).select('id'));
      }
      assert.equal((await query(database.from('notifications').select('id').in('id', ids))).length, 0);
      record('Temporary notifications removed and original read states restored');
    }
  } catch (error) {
    report.status = 'failed';
    report.cleanupError = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  }
  report.finishedAt = new Date().toISOString();
  await writeFile(join(evidence, 'verification-notifications-browser.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
}
