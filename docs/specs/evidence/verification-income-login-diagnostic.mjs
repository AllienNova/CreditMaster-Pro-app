import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { fixtures, credentials } from '../../../scripts/verification-seed.mjs';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const result = { errors: [], responses: [], failures: [], consoleErrors: [], requests: [] };
const safeUrl = value => { try { const url = new URL(value); return url.origin + url.pathname; } catch { return 'invalid-url'; } };
page.on('console', message => { if (message.type() === 'error') result.consoleErrors.push(message.text()); });
page.on('request', request => result.requests.push({ url: safeUrl(request.url()), method: request.method() }));
page.on('pageerror', error => result.errors.push({ name: error.name, message: error.message, stack: error.stack }));
page.on('response', response => { const url = safeUrl(response.url()); result.responses.push({ url, status: response.status() }); });
page.on('requestfailed', request => result.failures.push({ url: safeUrl(request.url()), error: request.failure()?.errorText }));
try {
  await page.goto('http://127.0.0.1:3100/auth/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('input[type="password"]').waitFor({ state: 'visible' });
  await page.waitForLoadState('networkidle', { timeout: 60000 });
  result.hydration = await page.locator('input[type="email"]').evaluate(input => ({ ready: document.readyState, reactKeys: Object.keys(input).filter(key => key.startsWith('__react')), scripts: [...document.scripts].filter(script => script.src).map(script => ({ src: new URL(script.src).pathname })) }));
  await page.waitForFunction(() => [...document.querySelectorAll('input')].some(input => Object.keys(input).some(key => key.startsWith('__reactProps'))), { timeout: 30000 });
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
 await page.getByRole('button', { name: 'Hide password', exact: true }).waitFor({ state: 'visible' });
 await page.getByRole('button', { name: 'Hide password', exact: true }).click();
 await page.locator('input[type="email"]').fill(fixtures.users.find(user => user.role === 'owner').email);
  await page.locator('input[type="password"]').fill(credentials().password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL(url => !url.pathname.includes('/auth/login'), { timeout: 30000 });
} catch (error) { result.failure = error.message; }
finally {
  result.path = new URL(page.url()).pathname;
  result.buttons = await page.getByRole('button').allTextContents();
  await browser.close();
  writeFileSync(new URL('./verification-income-login-diagnostic.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
