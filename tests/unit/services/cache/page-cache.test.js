/**
 * Unit tests for the page cache service
 */
import { describe, test, expect, beforeEach } from '@jest/globals';
import { PageCache } from '../../../../src/services/cache/page-cache.js';
import { MemoryCacheBackend } from '../../../../src/services/cache/memory-backend.js';

const response = { body: '<html>about</html>', contentType: 'text/html; charset=utf-8' };

describe('Page cache', () => {
  let now;
  let cache;
  const at = (iso) => { now = new Date(iso); };

  beforeEach(() => {
    at('2027-03-11T10:00:00Z');
    cache = new PageCache(new MemoryCacheBackend(1024 * 1024), { lifetime: 60, clock: () => now, timeZone: () => 'Europe/Berlin' });
  });

  test('a key is made of format and path', () => {
    expect(PageCache.key('html', '/about')).toBe('html:/about');
    expect(PageCache.key('json', '/about')).not.toBe(PageCache.key('html', '/about'));
  });

  test('returns a kept response within its lifetime', async () => {
    await cache.store('html:/about', response, cache.generation);
    at('2027-03-11T10:00:59Z');

    expect(await cache.lookup('html:/about')).toEqual({ ...response, encoded: {} });
    expect(await cache.lookup('html:/other')).toBeUndefined();
  });

  test('a response expires after its lifetime', async () => {
    await cache.store('html:/about', response, cache.generation);
    at('2027-03-11T10:01:00Z');

    expect(await cache.lookup('html:/about')).toBeUndefined();
  });

  test('a response expires at midnight in the time zone of the server', async () => {
    cache = new PageCache(new MemoryCacheBackend(1024 * 1024), { lifetime: 86400, clock: () => now, timeZone: () => 'Europe/Berlin' });
    at('2027-03-11T22:50:00Z'); // 23:50 in Berlin
    await cache.store('html:/events', response, cache.generation);
    at('2027-03-11T22:59:00Z');
    expect(await cache.lookup('html:/events')).toEqual({ ...response, encoded: {} });

    at('2027-03-11T23:05:00Z'); // 00:05 in Berlin, 23:05 in UTC
    expect(await cache.lookup('html:/events')).toBeUndefined();
  });

  test('a response rendered while the cache was cleared is not stored', async () => {
    const started = cache.generation;
    await cache.clear();
    await cache.store('html:/about', response, started);

    expect(await cache.lookup('html:/about')).toBeUndefined();
  });

  test('clear removes all kept responses', async () => {
    await cache.store('html:/about', response, cache.generation);
    await cache.store('json:/about', { body: '{}', contentType: 'application/json' }, cache.generation);
    await cache.clear();

    expect(await cache.lookup('html:/about')).toBeUndefined();
    expect(await cache.lookup('json:/about')).toBeUndefined();
  });

  describe('compressed copies', () => {
    const copy = { body: Buffer.from('compressed'), etag: 'W/"1"' };

    test('a copy is added to its entry and returned with it', async () => {
      await cache.store('html:/about', response, cache.generation);
      await cache.addCopy('html:/about', 'br', copy, cache.generation);
      await cache.addCopy('html:/about', 'gzip', { ...copy, body: Buffer.from('gz') }, cache.generation);

      const kept = await cache.lookup('html:/about');
      expect(kept.body).toBe(response.body);
      expect(kept.encoded.br).toEqual(copy);
      expect(kept.encoded.gzip.body.toString()).toBe('gz');
    });

    test('a copy keeps the expiry of its entry', async () => {
      await cache.store('html:/about', response, cache.generation);
      at('2027-03-11T10:00:30Z');
      await cache.addCopy('html:/about', 'br', copy, cache.generation);
      at('2027-03-11T10:01:00Z');

      expect(await cache.lookup('html:/about')).toBeUndefined();
    });

    test('no copy is added after a clear or when the entry is gone', async () => {
      await cache.store('html:/about', response, cache.generation);
      const started = cache.generation;
      await cache.clear();
      await cache.store('html:/about', response, cache.generation);

      await cache.addCopy('html:/about', 'br', copy, started);
      await cache.addCopy('html:/other', 'br', copy, cache.generation);

      expect((await cache.lookup('html:/about')).encoded).toEqual({});
      expect(await cache.lookup('html:/other')).toBeUndefined();
    });

    test('a clear removes the copies with their entries', async () => {
      await cache.store('html:/about', response, cache.generation);
      await cache.addCopy('html:/about', 'br', copy, cache.generation);
      await cache.clear();

      expect(await cache.lookup('html:/about')).toBeUndefined();
    });
  });
});
