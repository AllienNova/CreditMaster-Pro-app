import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';

const configUrl = new URL('../../next.config.js', import.meta.url);
const source = readFileSync(configUrl, 'utf8');

async function redirects(env) {
  const context = { process: { env }, URL, module: { exports: {} }, require: createRequire(configUrl) };
  vm.runInNewContext(source, context, { filename: 'next.config.js' });
  return context.module.exports.redirects();
}

// The Dispute Accelerator wrote no letter (every submit was a 400) and its page
// is gone (slice 9d); old links and bookmarks reach the dispute form instead.
for (const mode of ['development', 'production']) {
  test(`${mode}: /credit-repair/disputes redirects to /disputes/new, temporarily, unconditionally`, async () => {
    const found = (await redirects({ NODE_ENV: mode })).filter((r) => r.source === '/credit-repair/disputes');
    assert.equal(found.length, 1);
    assert.deepEqual(Object.keys(found[0]).sort(), ['destination', 'permanent', 'source']);
    assert.equal(found[0].destination, '/disputes/new');
    assert.equal(found[0].permanent, false);
  });
}
