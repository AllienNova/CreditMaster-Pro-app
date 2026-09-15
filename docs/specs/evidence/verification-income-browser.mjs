import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { root, workdir, apiUrl, localStatus } from '../../../scripts/verification-env.mjs';
import { fixtures, credentials, authenticatedClient } from '../../../scripts/verification-seed.mjs';
import { assertRuntimeProvenance } from '../../../scripts/verification-provenance.mjs';

const baseUrl = 'http://127.0.0.1:3100';
const evidenceDirectory = join(root, 'docs/specs/evidence');
const evidence = { startedAt: new Date().toISOString(), checks: [], errors: [], cleanup: [] };
const owner = fixtures.users.find(user => user.role === 'owner');
const other = fixtures.users.find(user => user.role === 'other');
const status = localStatus();
const admin = createClient(apiUrl, status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const prefix = `income-verification-${randomUUID()}`;
const rows = [];
const roles = [];
let browser, page, stage = 'runtime provenance';
const check = name => { evidence.checks.push(name); console.log(`PASS: ${name}`); };
const dbResult = ({ data, error }) => { assert.equal(error, null); return data; };
const provenance = () => assertRuntimeProvenance({ projectRoot: root, mode: 'web', registryDirectory: workdir, baseUrl, expectedRunId: evidence.runtime?.runId });
const now = new Date();
const monthDate = offset => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 15)).toISOString().slice(0, 10);
const sourceName = `${prefix} employer`;
const addRow = (id, values = {}) => rows.push({ id: `${prefix}-${id}`, transaction_id: `${prefix}-${id}`, user_id: owner.id, account_id: prefix, date: monthDate(-1), amount: -0.01, name: 'Payroll deposit', merchant_name: sourceName, category: ['Transfer', 'Payroll'], is_pending: false, ...values });
const api = async (headers, query = '') => {
  const response = await fetch(`${baseUrl}/api/financial/income/history${query}`, { headers });
  return { status: response.status, cacheControl: response.headers.get('cache-control'), body: await response.json() };
};
try {
  evidence.runtime = await provenance();
  for (const user of [owner, other]) {
    const profile = dbResult(await admin.from('profiles').select('role').eq('id', user.id).single());
    roles.push({ id: user.id, role: profile.role });
    dbResult(await admin.from('profiles').update({ role: 'premium' }).eq('id', user.id));
  }
  const ownerClient = await authenticatedClient(owner);
  const otherClient = await authenticatedClient(other);
  const ownerSession = (await ownerClient.auth.getSession()).data.session;
  const otherSession = (await otherClient.auth.getSession()).data.session;
  assert.ok(ownerSession?.access_token);
  assert.ok(otherSession?.access_token);
  const ownerHeaders = { Authorization: `Bearer ${ownerSession.access_token}` };
  const otherHeaders = { Authorization: `Bearer ${otherSession.access_token}` };
  stage = 'baseline income';
  const baseline = {};
  for (const months of ['3', '6', '12']) {
    const response = await api(ownerHeaders, `?months=${months}`);
    assert.equal(response.status, 200);
    assert.equal(response.cacheControl, 'private, no-store');
    baseline[months] = response.body.data;
  }
  const otherBaseline = await api(otherHeaders, '?months=6');
  assert.equal(otherBaseline.status, 200);
  stage = 'seed transactions';
  for (let index = 0; index < 1001; index++) addRow(`salary-${index}`);
  addRow('old-income', { date: monthDate(-5), amount: -100.20 });
  addRow('current-income', { date: monthDate(0), amount: -200 });
  addRow('too-old-income', { date: monthDate(-13), amount: -300 });
  addRow('pending', { amount: -400, is_pending: true });
  addRow('transfer', { amount: -500, category: ['Transfer', 'Credit'] });
  addRow('refund', { amount: -600, category: ['Shops', 'Refund'] });
  addRow('unclassified', { amount: -700, category: null });
  addRow('expense', { amount: 800 });
  addRow('foreign', { user_id: other.id, amount: -900, merchant_name: `${prefix} foreign employer` });
  for (let index = 0; index < rows.length; index += 250) dbResult(await admin.from('transactions').insert(rows.slice(index, index + 250)));
  check('Local fixtures include more than 1,000 posted income payments and excluded transaction categories');
  stage = 'API pagination and calculation';
  const results = {};
  for (const months of ['3', '6', '12']) {
    const response = await api(ownerHeaders, `?months=${months}`);
    assert.equal(response.status, 200);
    const data = response.body.data;
    const addedCents = months === '3' ? 1001 : 11021;
    assert.equal(data.totalCents, baseline[months].totalCents + addedCents);
    assert.equal(data.averageMonthlyCents, Math.round(data.totalCents / Number(months)));
    assert.equal(data.projectedAnnualCents, Math.round(data.totalCents * (12 / Number(months))));
    assert.equal(data.months.length, Number(months));
    assert.equal(data.months.reduce((sum, month) => sum + month.totalCents, 0), data.totalCents);
    const source = data.sources.find(source => source.name === sourceName);
    assert.equal(source.totalCents, addedCents);
    assert.equal(source.paymentCount, months === '3' ? 1001 : 1002);
    assert.equal(source.lastReceived, monthDate(-1));
    results[months] = data;
  }
  check('All 3 periods return complete paginated income with exact cents, calendar windows, and correct averages');
  stage = 'authorization and validation';
  assert.equal((await api({})).status, 401);
  for (const value of ['', '0', '2', '4', '13', '3.0', '03', 'NaN', '-3']) assert.equal((await api(ownerHeaders, `?months=${encodeURIComponent(value)}`)).status, 400);
  const spoofedOwner = await api(ownerHeaders, `?months=6&userId=${other.id}&user_id=${other.id}`);
  assert.deepEqual(spoofedOwner.body.data, results['6']);
  const foreign = await api(otherHeaders, `?months=6&userId=${owner.id}&user_id=${owner.id}`);
  assert.equal(foreign.status, 200);
  assert.equal(foreign.body.data.totalCents, otherBaseline.body.data.totalCents + 90000);
  assert.equal(foreign.body.data.sources.some(source => source.name === sourceName), false);
  check('Anonymous access and 9 invalid periods are rejected; owner spoofing cannot expose another account');
  stage = 'real browser login';
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(90000);
  page.on('pageerror', error => evidence.errors.push(`${error.name}: ${error.message}\n${error.stack ?? ''}`));
  await page.goto(`${baseUrl}/auth/login`, { waitUntil: 'domcontentloaded' });
  await page.locator('input[type="password"]').waitFor({ state: 'visible' });
  await page.waitForLoadState('networkidle', { timeout: 60000 });
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await page.getByRole('button', { name: 'Hide password', exact: true }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Hide password', exact: true }).click();
  await page.locator('input[type="email"]').fill(owner.email);
  await page.locator('input[type="password"]').fill(credentials().password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL(url => !url.pathname.startsWith('/auth/login'), { timeout: 60000 });
  stage = 'income page JSON rendering';
  const initialResponse = page.waitForResponse(response => response.url().includes('/api/financial/income/history?months=6'));
  await page.goto(`${baseUrl}/financial/income`, { waitUntil: 'domcontentloaded' });
  assert.equal((await initialResponse).status(), 200);
  await page.getByText(sourceName, { exact: true }).waitFor({ state: 'visible' });
  const sources = page.getByRole('region', { name: 'Income sources' });
  assert.match(await sources.innerText(), /\$110\.21/);
  assert.match(await sources.innerText(), /1002 payments/);
  const monthly = page.getByRole('region', { name: 'Monthly income' });
  assert.match(await monthly.innerText(), /\$10\.01/);
  check('Income page renders real JSON dates, exact dollar amounts, and all paginated payments');
  stage = 'period selection';
  for (const [label, months] of [['3 months', '3'], ['1 year', '12']]) {
    const responsePromise = page.waitForResponse(response => response.url().includes(`/api/financial/income/history?months=${months}`));
    const button = page.getByRole('button', { name: label, exact: true });
    await button.click();
    assert.equal((await responsePromise).status(), 200);
    await page.getByText(sourceName, { exact: true }).waitFor({ state: 'visible' });
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.match(await sources.innerText(), months === '3' ? /\$10\.01/ : /\$110\.21/);
  }
  check('Period controls fetch and render the selected 3-month and 12-month income histories');
  stage = 'reload persistence';
  const reloadResponse = page.waitForResponse(response => response.url().includes('/api/financial/income/history?months=6'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal((await reloadResponse).status(), 200);
  await page.getByText(sourceName, { exact: true }).waitFor({ state: 'visible' });
  assert.match(await sources.innerText(), /\$110\.21/);
  check('Reload restores the default 6-month view from persisted database transactions');
  stage = 'mobile layout';
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path: join(evidenceDirectory, 'verification-income-mobile.png'), fullPage: true });
  check('Income page fits a 390px viewport without horizontal overflow');
  stage = 'runtime provenance';
  await provenance();
  assert.deepEqual(evidence.errors, []);
  check('Browser run stayed on the verified source snapshot without uncaught JavaScript errors');
} catch (error) {
  evidence.errors.push(error.message);
  evidence.failureStage = stage;
  if (page) {
    evidence.failurePath = new URL(page.url()).pathname;
    await page.screenshot({ path: join(evidenceDirectory, 'verification-income-failure.png'), fullPage: true }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const user of [owner, other]) {
    const { error } = await admin.from('transactions').delete().eq('user_id', user.id).eq('account_id', prefix);
    if (error) evidence.errors.push(`Fixture cleanup failed for ${user.role}: ${error.message}`);
    else evidence.cleanup.push(`Removed ${user.role} income fixtures`);
  }
  for (const role of roles) {
    const { error } = await admin.from('profiles').update({ role: role.role }).eq('id', role.id);
    if (error) evidence.errors.push('Role restoration failed');
    else evidence.cleanup.push('Restored original profile role');
  }
  evidence.finishedAt = new Date().toISOString();
  evidence.status = evidence.errors.length ? 'FAIL' : 'PASS';
  if (evidence.errors.length) process.exitCode = 1;
  writeFileSync(join(evidenceDirectory, 'verification-income-browser.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify({ status: evidence.status, checks: evidence.checks.length, errors: evidence.errors, cleanup: evidence.cleanup, failureStage: evidence.failureStage }, null, 2));
}
