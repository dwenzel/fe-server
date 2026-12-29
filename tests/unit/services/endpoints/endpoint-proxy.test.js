/**
 * Unit tests for the endpoint proxy, against a stub source
 */
import { describe, test, expect, beforeEach } from '@jest/globals';
import { EndpointProxy, sourceAddress, isJson } from '../../../../src/services/endpoints/endpoint-proxy.js';
import { MemoryCacheBackend } from '../../../../src/services/cache/memory-backend.js';

const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

describe('Endpoint proxy', () => {
  let now;
  let calls;
  let source;
  let proxy;
  const settings = (overrides = {}) => ({
    endpoints: new Map([['jobs', 'https://cms.example.org/?type=100']]),
    lifetime: 300000,
    staleLimit: 86400000,
    timeout: 1000,
    maxSize: 1024,
    ...overrides
  });
  const create = (overrides) => {
    proxy = new EndpointProxy(settings(overrides), {
      backend: new MemoryCacheBackend(1024 * 1024),
      clock: () => now,
      fetch: async (url, init) => {
        calls.push({ url, init });
        return source(url, init);
      }
    });
  };
  const text = answer => answer.body.toString('utf8');
  /** Lets a background refresh finish. */
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));

  beforeEach(() => {
    now = 1_000_000;
    calls = [];
    source = async () => json({ jobs: 1 });
    create();
  });

  describe('status', () => {
    test('gives the backend figures and the lifetime in seconds', async () => {
      expect(await proxy.status()).toEqual({ entries: 0, tags: 0, size: 0, maxSize: 1024 * 1024, lifetime: 300 });
      await proxy.answer('jobs', '', {});
      const status = await proxy.status();
      expect(status.entries).toBe(1);
      expect(status.size).toBeGreaterThan(0);
    });

    test('without backend figures, only the lifetime', async () => {
      proxy = new EndpointProxy(settings(), { backend: { get: async () => null, set: async () => {} } });
      expect(await proxy.status()).toEqual({ lifetime: 300 });
    });
  });

  describe('the source address', () => {
    test('appends the request query to the address and its own query', () => {
      expect(sourceAddress('https://cms.example.org/?type=100', 'category=7&q=a%20b')).toBe('https://cms.example.org/?type=100&category=7&q=a+b');
      expect(sourceAddress('https://cms.example.org/feed', '')).toBe('https://cms.example.org/feed');
    });

    test('JSON content types', () => {
      expect(['application/json', 'application/json; charset=utf-8', 'application/ld+json', 'APPLICATION/JSON'].every(isJson)).toBe(true);
      expect(['text/html', 'text/json', '', undefined, null].some(isJson)).toBe(false);
    });
  });

  describe('forwarding', () => {
    test('returns the JSON answer of the source and passes only Accept and Accept-Language', async () => {
      const answer = await proxy.answer('jobs', 'category=7', { accept: 'application/json', 'accept-language': 'de', cookie: 'session=1', authorization: 'Bearer x', 'x-forwarded-for': '1.2.3.4' });

      expect(answer).toEqual(expect.objectContaining({ status: 200, cache: 'MISS', contentType: 'application/json; charset=utf-8' }));
      expect(JSON.parse(text(answer))).toEqual({ jobs: 1 });
      expect(calls[0].url).toBe('https://cms.example.org/?type=100&category=7');
      expect(calls[0].init.headers).toEqual({ 'user-agent': 'Fortlet', accept: 'application/json', 'accept-language': 'de' });
      expect(calls[0].init.redirect).toBe('manual');
    });

    test('a 404 with JSON is returned and not kept', async () => {
      source = async () => json({ error: 'none' }, 404);

      expect(await proxy.answer('jobs', '')).toEqual(expect.objectContaining({ status: 404, cache: 'MISS' }));
      expect(await proxy.answer('jobs', '')).toEqual(expect.objectContaining({ status: 404, cache: 'MISS' }));
      expect(calls.length).toBe(2);
    });

    test('a redirect, an answer that is not JSON, a server error and a failed request give 502', async () => {
      for (const failing of [
        async () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.example.org/' } }),
        async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
        async () => json({ error: 'down' }, 503),
        async () => { throw new TypeError('fetch failed'); }
      ]) {
        source = failing;
        expect(await proxy.answer('jobs', '')).toEqual({ status: 502, error: 'The source did not give a usable answer', cache: 'MISS', fresh: 0 });
      }
    });

    test('an answer above the size limit gives 502, by its length or while reading', async () => {
      source = async () => new Response('x'.repeat(10), { headers: { 'content-type': 'application/json', 'content-length': '2048' } });
      expect((await proxy.answer('jobs', '')).status).toBe(502);

      source = async () => new Response(new ReadableStream({
        start(controller) {
          for (let i = 0; i < 4; i += 1) {
            controller.enqueue(new TextEncoder().encode('y'.repeat(400)));
          }
          controller.close();
        }
      }), { headers: { 'content-type': 'application/json' } });
      expect((await proxy.answer('jobs', 'chunks')).status).toBe(502);
    });

    test('a source that does not answer within the timeout gives 504', async () => {
      create({ timeout: 20 });
      source = (url, init) => new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason));
      });

      expect(await proxy.answer('jobs', '')).toEqual({ status: 504, error: 'The source did not answer in time', cache: 'MISS', fresh: 0 });
    });
  });

  describe('kept answers', () => {
    test('within the lifetime the kept answer is returned without asking the source', async () => {
      await proxy.answer('jobs', '');
      now += 240000;

      const answer = await proxy.answer('jobs', '');

      expect(answer.cache).toBe('HIT');
      expect(JSON.parse(text(answer))).toEqual({ jobs: 1 });
      expect(calls.length).toBe(1);
    });

    test('tells how long an answer stays within the lifetime: full when fetched, less when kept, none when stale or failed', async () => {
      expect((await proxy.answer('jobs', '')).fresh).toBe(300000);
      now += 60000;
      expect((await proxy.answer('jobs', '')).fresh).toBe(240000);
      now += 241000;
      expect((await proxy.answer('jobs', '')).fresh).toBe(0);
      source = async () => { throw new Error('down'); };
      expect((await proxy.answer('jobs', 'other=1')).fresh).toBe(0);
      source = async () => json({ error: 'gone' }, 404);
      expect((await proxy.answer('jobs', 'other=2')).fresh).toBe(0);
    });

    test('another query string asks the source', async () => {
      await proxy.answer('jobs', 'a=1');
      expect((await proxy.answer('jobs', 'a=2')).cache).toBe('MISS');
      expect(calls.length).toBe(2);
    });

    test('after the lifetime the kept answer is returned and refreshed once in the background', async () => {
      await proxy.answer('jobs', '');
      now += 301000;
      source = async () => json({ jobs: 2 });

      const [first, second] = await Promise.all([proxy.answer('jobs', ''), proxy.answer('jobs', '')]);
      await settle();

      expect([first.cache, second.cache]).toEqual(['STALE', 'STALE']);
      expect(JSON.parse(text(first))).toEqual({ jobs: 1 });
      expect(calls.length).toBe(2);
      const after = await proxy.answer('jobs', '');
      expect(after.cache).toBe('HIT');
      expect(JSON.parse(text(after))).toEqual({ jobs: 2 });
    });

    test('a failed refresh keeps the last good answer', async () => {
      await proxy.answer('jobs', '');
      now += 7200000;
      source = async () => { throw new TypeError('fetch failed'); };

      const answer = await proxy.answer('jobs', '');
      await settle();

      expect(answer.cache).toBe('STALE');
      expect(JSON.parse(text(answer))).toEqual({ jobs: 1 });
      expect((await proxy.answer('jobs', '')).cache).toBe('STALE');
    });

    test('beyond the stale limit the request waits for the source, and fails without an answer', async () => {
      await proxy.answer('jobs', '');
      now += 86400000;
      source = async () => { throw new TypeError('fetch failed'); };

      expect((await proxy.answer('jobs', '')).status).toBe(502);
    });

    test('concurrent requests without an answer share one source request', async () => {
      let release;
      source = () => new Promise(resolve => { release = () => resolve(json({ jobs: 3 })); });

      const both = Promise.all([proxy.answer('jobs', ''), proxy.answer('jobs', '')]);
      await settle();
      release();
      const [first, second] = await both;

      expect(calls.length).toBe(1);
      expect([first.status, second.status]).toEqual([200, 200]);
    });
  });
});
