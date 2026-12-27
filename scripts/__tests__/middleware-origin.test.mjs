import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

// Next installs this global in its server bootstrap. Exercise the same adapter
// used by middleware, including its outgoing Location normalization.
globalThis.AsyncLocalStorage = AsyncLocalStorage;
const { adapter } = await import('next/dist/server/web/adapter.js');
const { NextResponse } = await import('next/dist/server/web/spec-extension/response.js');
const configSource = readFileSync(
  process.env.MIDDLEWARE_ORIGIN_CONFIG_PATH || new URL('../../next.config.js', import.meta.url),
  'utf8',
);
// next.config.js is CommonJS and requires project files; resolve them from the
// repository's config, as Next does, whichever copy of the config is under test.
const configRequire = createRequire(new URL('../../next.config.js', import.meta.url));

function loadConfig(mode) {
  const context = { process: { env: { NODE_ENV: mode } }, URL, module: { exports: {} }, require: configRequire };
  vm.runInNewContext(configSource, context, { filename: 'next.config.js' });
  return context.module.exports;
}

async function redirectThroughMiddleware(origin, destination, config) {
  const previous = process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE;
  if (config.skipMiddlewareUrlNormalize) {
    process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE = '1';
  } else {
    delete process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE;
  }
  let observedOrigin;
  try {
    const result = await adapter({
      page: '/src/middleware',
      request: {
        url: `${origin}/admin`,
        method: 'GET',
        headers: { host: new URL(origin).host },
        nextConfig: config,
      },
      handler(request) {
        observedOrigin = new URL(request.url).origin;
        return NextResponse.redirect(new URL(destination, request.url));
      },
    });
    await result.waitUntil;
    return { observedOrigin, location: result.response.headers.get('location') };
  } finally {
    if (previous === undefined) delete process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE;
    else process.env.__NEXT_NO_MIDDLEWARE_URL_NORMALIZE = previous;
  }
}

for (const origin of ['http://127.0.0.1:3100', 'http://localhost:3100', 'http://[::1]:3100']) {
  for (const destination of ['/auth/login?redirect=%2Fadmin', '/dashboard?error=unauthorized']) {
    test(`development redirect preserves ${origin} for ${destination}`, async () => {
      const result = await redirectThroughMiddleware(origin, destination, loadConfig('development'));
      assert.equal(result.observedOrigin, origin, 'middleware must receive the original cookie origin');
      assert.equal(result.location, `${origin}${destination}`, 'redirect must stay on the cookie origin');
    });
  }
}

for (const mode of [undefined, 'test', 'production', 'staging', 'Development', '']) {
  test(`URL normalization stays enabled outside exact development mode: ${String(mode)}`, () => {
    assert.notEqual(loadConfig(mode).skipMiddlewareUrlNormalize, true);
  });
}

test('production middleware preserves the public application origin', async () => {
  const origin = 'https://app.fynvita.com';
  const destination = '/auth/login?redirect=%2Fadmin';
  const result = await redirectThroughMiddleware(origin, destination, loadConfig('production'));
  assert.equal(result.observedOrigin, origin);
  assert.equal(result.location, `${origin}${destination}`);
});
