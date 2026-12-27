import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';

const configPath = process.env.LOCAL_CSP_CONFIG_PATH || new URL('../../next.config.js', import.meta.url);
const source = readFileSync(configPath, 'utf8');
// next.config.js is CommonJS and requires project files; resolve them from the
// repository's config, as Next does, whichever copy of the config is under test.
const configRequire = createRequire(new URL('../../next.config.js', import.meta.url));
const baselineConnect = "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com https://*.aimlapi.com https://*.alpaca.markets https://*.drivewealth.io https://*.plaid.com";

async function headers(env = {}) {
  const context = { process: { env }, URL, module: { exports: {} }, require: configRequire };
  vm.runInNewContext(source, context, { filename: 'next.config.js' });
  const entries = await context.module.exports.headers();
  return Object.fromEntries(entries.find((entry) => entry.source === '/:path*').headers.map(({ key, value }) => [key, value]));
}

function connect(policy) {
  return policy.split('; ').find((directive) => directive.startsWith('connect-src '));
}

for (const [url, origins] of [
  ['http://127.0.0.1:54421', 'http://127.0.0.1:54421 ws://127.0.0.1:54421'],
  ['http://localhost:54421/', 'http://localhost:54421 ws://localhost:54421'],
  ['http://[::1]:54421', 'http://[::1]:54421 ws://[::1]:54421'],
  ['https://localhost:54421', 'https://localhost:54421 wss://localhost:54421'],
]) {
  test(`development permits only configured local origins: ${url}`, async () => {
    const baseline = await headers({ NODE_ENV: 'development' });
    const actual = await headers({ NODE_ENV: 'development', NEXT_PUBLIC_SUPABASE_URL: url });
    assert.equal(connect(actual['Content-Security-Policy']), `${baselineConnect} ${origins}`);
    assert.equal(actual['Content-Security-Policy'].replace(` ${origins}`, ''), baseline['Content-Security-Policy']);
    delete actual['Content-Security-Policy'];
    delete baseline['Content-Security-Policy'];
    assert.deepEqual(actual, baseline);
  });
}

for (const mode of [undefined, 'test', 'staging', 'production', 'Development', '']) {
  test(`environment ${String(mode)} preserves the original CSP and HSTS behavior`, async () => {
    const env = mode === undefined ? {} : { NODE_ENV: mode };
    const baseline = await headers(env);
    const actual = await headers({ ...env, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54421' });
    assert.deepEqual(actual, baseline);
    assert.equal(connect(actual['Content-Security-Policy']), baselineConnect);
    assert.equal(actual['Strict-Transport-Security'], mode === 'production' ? 'max-age=31536000; includeSubDomains; preload' : undefined);
  });
}

for (const url of [
  undefined, '', 'not a URL', 'http://localhost:99999',
  'https://project.supabase.co', 'http://192.168.1.2:54421',
  'http://localhost.evil.example:54421', 'http://127.0.0.1.evil.example',
  'http://0.0.0.0:54421', 'http://[::]:54421',
  'ws://localhost:54421', 'ftp://localhost:54421', 'javascript:alert(1)',
  'http://user:password@localhost:54421', 'http://user@localhost:54421',
  'http://localhost:54421/rest/v1', 'http://localhost:54421/?x=1', 'http://localhost:54421/#fragment',
]) {
  test(`development withholds exception for invalid or nonlocal configuration: ${String(url)}`, async () => {
    const baseline = await headers({ NODE_ENV: 'development' });
    const actual = await headers({ NODE_ENV: 'development', NEXT_PUBLIC_SUPABASE_URL: url });
    assert.deepEqual(actual, baseline);
    assert.equal(connect(actual['Content-Security-Policy']), baselineConnect);
  });
}
