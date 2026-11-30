import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('./supabase/functions/tmdb-proxy/index.ts', import.meta.url), 'utf8');
const { createHandler } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const origin = 'https://pedrozaquieu.github.io';
const req = (query, options = {}) => new Request(`https://example.supabase.co/functions/v1/tmdb-proxy?${query}`, { headers: { Origin: origin }, ...options });

test('public metadata proxy keeps token upstream and caches repeated searches', async () => {
  let calls = 0;
  const handler = createHandler({ token: 'test-secret', origin, fetcher: async (url, init) => {
    calls++;
    assert.equal(new URL(url).hostname, 'api.themoviedb.org');
    assert.equal(init.headers.Authorization, 'Bearer test-secret');
    return Response.json({ results: [{ id: 550 }] });
  } });
  for (let i = 0; i < 2; i++) {
    const response = await handler(req('path=search/movie&query=Clube+da+Luta'));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { results: [{ id: 550 }] });
  }
  assert.equal(calls, 1);
});

test('blocks arbitrary paths, credential injection and invalid parameters before fetch', async () => {
  const handler = createHandler({ token: 'secret', origin, fetcher: () => assert.fail('must not fetch') });
  for (const query of ['path=https://evil.test', 'path=account/123', 'path=movie/../account', 'path=movie/1&api_key=secret', 'path=movie/1&page=501', 'path=movie/1&path=movie/2', 'path=search/movie']) {
    assert.equal((await handler(req(query))).status, 400, query);
  }
  assert.equal((await handler(req('path=movie/1', { method: 'POST', headers: { Origin: origin } }))).status, 405);
  assert.equal((await handler(req('path=movie/1', { headers: { Origin: 'https://evil.test' } }))).status, 403);
});

test('preflight succeeds without secrets; configuration and upstream errors do not leak secrets', async () => {
  const missing = createHandler({ origin });
  assert.equal((await missing(req('', { method: 'OPTIONS', headers: { Origin: origin } }))).status, 204);
  assert.equal((await missing(req('path=configuration'))).status, 503);
  const handler = createHandler({ token: 'secret', origin, fetcher: async () => new Response('secret', { status: 401 }) });
  const response = await handler(req('path=configuration'));
  assert.equal(response.status, 502);
  assert.ok(!(await response.text()).includes('secret'));
});

test('instance request budget returns retry information', async () => {
  const handler = createHandler({ token: 'secret', origin, now: () => 100000, fetcher: async () => Response.json({}) });
  for (let id = 1; id <= 120; id++) assert.equal((await handler(req(`path=movie/${id}`))).status, 200);
  const response = await handler(req('path=movie/121'));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '60');
});
