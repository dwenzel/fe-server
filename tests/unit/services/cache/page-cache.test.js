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
    await cache.store('html:/about', response, cache.sequence);
    at('2027-03-11T10:00:59Z');

    expect(await cache.lookup('html:/about')).toEqual(expect.objectContaining({ ...response, encoded: {} }));
    expect(await cache.lookup('html:/other')).toBeUndefined();
  });

  test('a response expires after its lifetime', async () => {
    await cache.store('html:/about', response, cache.sequence);
    at('2027-03-11T10:01:00Z');

    expect(await cache.lookup('html:/about')).toBeUndefined();
  });

  test('a response kept for a limited time expires then and tells the seconds left; 0 keeps nothing', async () => {
    await cache.store('html:/job/a-1', { ...response, keepFor: 20 }, cache.sequence);
    await cache.store('html:/job/b-2', { ...response, keepFor: 0 }, cache.sequence);
    await cache.store('html:/job/c-3', { ...response, keepFor: 600 }, cache.sequence);
    at('2027-03-11T10:00:05Z');

    expect((await cache.lookup('html:/job/a-1')).keepFor).toBe(15);
    expect(await cache.lookup('html:/job/b-2')).toBeUndefined();
    // A limit beyond the cache's own lifetime changes nothing
    expect((await cache.lookup('html:/job/c-3')).keepFor).toBeUndefined();
    expect((await cache.lookup('html:/about')) === undefined).toBe(true);
    at('2027-03-11T10:00:20Z');
    expect(await cache.lookup('html:/job/a-1')).toBeUndefined();
    expect(await cache.lookup('html:/job/c-3')).toBeDefined();
  });

  test('a response expires at midnight in the time zone of the server', async () => {
    cache = new PageCache(new MemoryCacheBackend(1024 * 1024), { lifetime: 86400, clock: () => now, timeZone: () => 'Europe/Berlin' });
    at('2027-03-11T22:50:00Z'); // 23:50 in Berlin
    await cache.store('html:/events', response, cache.sequence);
    at('2027-03-11T22:59:00Z');
    expect(await cache.lookup('html:/events')).toEqual(expect.objectContaining({ ...response, encoded: {} }));

    at('2027-03-11T23:05:00Z'); // 00:05 in Berlin, 23:05 in UTC
    expect(await cache.lookup('html:/events')).toBeUndefined();
  });

  test('a response rendered while the cache was cleared is not stored', async () => {
    const started = cache.sequence;
    await cache.clear();
    await cache.store('html:/about', response, started);

    expect(await cache.lookup('html:/about')).toBeUndefined();
  });

  test('clear removes all kept responses', async () => {
    await cache.store('html:/about', response, cache.sequence);
    await cache.store('json:/about', { body: '{}', contentType: 'application/json' }, cache.sequence);
    await cache.clear();

    expect(await cache.lookup('html:/about')).toBeUndefined();
    expect(await cache.lookup('json:/about')).toBeUndefined();
  });

  describe('compressed copies', () => {
    const copy = { body: Buffer.from('compressed'), etag: 'W/"1"' };

    test('a copy is added to its entry and returned with it', async () => {
      await cache.store('html:/about', response, cache.sequence);
      const { version } = await cache.lookup('html:/about');
      await cache.addCopy('html:/about', 'br', copy, version);
      await cache.addCopy('html:/about', 'gzip', { ...copy, body: Buffer.from('gz') }, version);

      const kept = await cache.lookup('html:/about');
      expect(kept.body).toBe(response.body);
      expect(kept.encoded.br).toEqual(copy);
      expect(kept.encoded.gzip.body.toString()).toBe('gz');
    });

    test('a copy keeps the expiry of its entry', async () => {
      await cache.store('html:/about', response, cache.sequence);
      at('2027-03-11T10:00:30Z');
      await cache.addCopy('html:/about', 'br', copy, (await cache.lookup('html:/about')).version);
      at('2027-03-11T10:01:00Z');

      expect(await cache.lookup('html:/about')).toBeUndefined();
    });

    test('no copy is added to an entry that was replaced, or when the entry is gone', async () => {
      await cache.store('html:/about', response, cache.sequence);
      const { version } = await cache.lookup('html:/about');
      await cache.clear();
      await cache.store('html:/about', response, cache.sequence);

      await cache.addCopy('html:/about', 'br', copy, version);
      await cache.addCopy('html:/other', 'br', copy, version);

      expect((await cache.lookup('html:/about')).encoded).toEqual({});
      expect(await cache.lookup('html:/other')).toBeUndefined();
    });

    test('a clear removes the copies with their entries', async () => {
      await cache.store('html:/about', response, cache.sequence);
      await cache.addCopy('html:/about', 'br', copy, (await cache.lookup('html:/about')).version);
      await cache.clear();

      expect(await cache.lookup('html:/about')).toBeUndefined();
    });
  });

  describe('writes that remove the entries depending on them', () => {
    const store = (path, tags) => cache.store(`html:${path}`, { ...response, body: path }, cache.sequence, tags);
    const kept = async path => (await cache.lookup(`html:${path}`)) !== undefined;

    test('a write removes the entries sharing a tag and keeps the others', async () => {
      await store('/about', ['page:about', 'nav:root']);
      await store('/contact', ['page:contact', 'nav:root']);
      await store('/news', ['page:news', 'items:news']);

      expect(await cache.invalidate({ all: false, tags: ['page:about'] }, 'replacePage')).toBe(1);
      expect([await kept('/about'), await kept('/contact'), await kept('/news')]).toEqual([false, true, true]);

      expect(await cache.invalidate({ all: false, tags: ['nav:root', 'items:news'] })).toBe(2);
      expect(await kept('/contact')).toBe(false);
      expect(await kept('/news')).toBe(false);
    });

    test('a write that changes everything removes every entry', async () => {
      await store('/about', ['page:about']);
      await store('/contact', ['page:contact']);

      expect(await cache.invalidate({ all: true, tags: [] }, 'removePage')).toBe(2);
      expect(await kept('/contact')).toBe(false);
    });

    test('a response rendered during a write it depends on is not stored', async () => {
      const started = cache.sequence;
      await cache.invalidate({ all: false, tags: ['page:about'] });

      expect(await cache.store('html:/about', response, started, new Set(['page:about', 'tree']))).toBe(false);
      expect(await kept('/about')).toBe(false);
    });

    test('a response rendered during a write it does not depend on is stored', async () => {
      const started = cache.sequence;
      await cache.invalidate({ all: false, tags: ['page:about'] });
      await cache.invalidate({ all: false, tags: ['items:news'] });

      expect(await cache.store('html:/contact', response, started, new Set(['page:contact', 'tree']))).toBe(true);
      expect(await kept('/contact')).toBe(true);
    });

    test('a response rendered during a write that changes everything is not stored', async () => {
      const started = cache.sequence;
      await cache.clear();

      expect(await cache.store('html:/contact', response, started, ['page:contact'])).toBe(false);
    });

    test('a response that started before the writes the log still holds is not stored', async () => {
      cache = new PageCache(new MemoryCacheBackend(1024 * 1024), { lifetime: 60, clock: () => now, timeZone: () => 'Europe/Berlin', logSize: 2 });
      const started = cache.sequence;
      await cache.invalidate({ all: false, tags: ['page:a'] });
      await cache.invalidate({ all: false, tags: ['page:b'] });
      const later = cache.sequence - 2;
      await cache.invalidate({ all: false, tags: ['page:c'] });

      expect(cache.writes).toHaveLength(2);
      expect(await cache.store('html:/x', response, started, ['page:x'])).toBe(false);
      expect(await cache.store('html:/y', response, later + 1, ['page:y'])).toBe(true);
    });

    test('a copy keeps the tags of its entry', async () => {
      await store('/about', ['page:about']);
      await cache.addCopy('html:/about', 'br', { body: Buffer.from('x'), etag: 'W/"1"' }, (await cache.lookup('html:/about')).version);
      await cache.invalidate({ all: false, tags: ['page:about'] });

      expect(await kept('/about')).toBe(false);
    });

    test('the status reports the entries and what the last write removed', async () => {
      await store('/about', ['page:about', 'tree']);
      await store('/contact', ['page:contact', 'tree']);
      await cache.invalidate({ all: false, tags: ['page:about', 'pages:*'] }, 'replacePage');

      expect(await cache.status()).toEqual(expect.objectContaining({
        entries: 1,
        tags: 2,
        writes: 1,
        lastWrite: { cause: 'replacePage', all: false, tags: 2, removed: 1 }
      }));
    });

    test('each write is logged at level debug', async () => {
      const debug = [];
      cache = new PageCache(new MemoryCacheBackend(1024), { lifetime: 60, clock: () => now, timeZone: () => 'Europe/Berlin', logger: { debug: message => debug.push(message) } });
      await cache.store('html:/a', response, cache.sequence, ['page:a']);
      await cache.invalidate({ all: false, tags: ['page:a'] }, 'replacePage');
      await cache.clear('template set');

      expect(debug).toEqual(['Page cache: replacePage removed 1 entries (1 tags)', 'Page cache: template set removed 0 entries (all)']);
    });
  });
});
