/**
 * Unit tests for the memory cache backend
 */
import { describe, test, expect } from '@jest/globals';
import { MemoryCacheBackend } from '../../../../src/services/cache/memory-backend.js';

const entry = (body) => ({ body, contentType: 'text/html' });

describe('Memory cache backend', () => {
  test('returns what was kept, and nothing for an unknown key', async () => {
    const backend = new MemoryCacheBackend(100);
    await backend.set('a', entry('aaa'));

    expect(await backend.get('a')).toEqual(entry('aaa'));
    expect(await backend.get('b')).toBeUndefined();
  });

  test('replacing an entry counts its new size only', async () => {
    const backend = new MemoryCacheBackend(10);
    await backend.set('a', entry('aaaaaa'));
    await backend.set('a', entry('aaaaaaaa'));

    expect(await backend.get('a')).toEqual(entry('aaaaaaaa'));
    expect(backend.size).toBe(8);
  });

  test('drops the entries used least recently until a new one fits', async () => {
    const backend = new MemoryCacheBackend(10);
    await backend.set('a', entry('aaaa'));
    await backend.set('b', entry('bbbb'));
    await backend.get('a');
    await backend.set('c', entry('cccc'));

    expect(await backend.get('b')).toBeUndefined();
    expect(await backend.get('a')).toEqual(entry('aaaa'));
    expect(await backend.get('c')).toEqual(entry('cccc'));
    expect(backend.size).toBe(8);
  });

  test('counts bytes, not characters, and Buffers by length', async () => {
    const backend = new MemoryCacheBackend(10);
    await backend.set('umlaut', entry('ääää'));
    await backend.set('buffer', entry(Buffer.alloc(2)));

    expect(backend.size).toBe(10);
  });

  test('does not keep an entry larger than the limit, and keeps the others', async () => {
    const backend = new MemoryCacheBackend(4);
    await backend.set('a', entry('aa'));
    await backend.set('big', entry('bbbbb'));

    expect(await backend.get('big')).toBeUndefined();
    expect(await backend.get('a')).toEqual(entry('aa'));
  });

  test('clear removes all entries', async () => {
    const backend = new MemoryCacheBackend(100);
    await backend.set('a', entry('a'));
    await backend.set('b', entry('b'));
    await backend.clear();

    expect(await backend.get('a')).toBeUndefined();
    expect(backend.size).toBe(0);
  });

  test('counts the compressed copies of an entry with it, and drops them together', async () => {
    const backend = new MemoryCacheBackend(20);
    await backend.set('a', entry('aaaaaaaa'));
    await backend.set('a', { ...entry('aaaaaaaa'), encoded: { br: { body: Buffer.from('aaa') }, gzip: { body: Buffer.from('aaaa') } } });
    expect(backend.size).toBe(15);

    await backend.set('b', entry('bbbbbbbb'));

    expect(await backend.get('a')).toBeUndefined();
    expect(backend.size).toBe(8);
  });

  describe('tags', () => {
    test('invalidate removes every entry with one of the tags, each once, and keeps the others', async () => {
      const backend = new MemoryCacheBackend(1000);
      await backend.set('about', entry('a'), ['page:about', 'nav:root']);
      await backend.set('news', entry('n'), ['page:news', 'items:news', 'nav:root']);
      await backend.set('contact', entry('c'), ['page:contact']);

      expect(await backend.invalidate(['page:about', 'nav:root', 'page:unknown'])).toBe(2);

      expect(await backend.get('about')).toBeUndefined();
      expect(await backend.get('news')).toBeUndefined();
      expect(await backend.get('contact')).toEqual(entry('c'));
      expect(await backend.status()).toEqual({ entries: 1, tags: 1, size: 1 + 'page:contact'.length, maxSize: 1000 });
    });

    test('an entry without tags is removed only by clear', async () => {
      const backend = new MemoryCacheBackend(100);
      await backend.set('a', entry('a'));

      expect(await backend.invalidate(['page:a'])).toBe(0);
      expect(await backend.clear()).toBe(1);
      expect(await backend.get('a')).toBeUndefined();
    });

    test('replacing an entry replaces its tags', async () => {
      const backend = new MemoryCacheBackend(100);
      await backend.set('a', entry('a'), ['page:old']);
      await backend.set('a', entry('a'), ['page:new']);

      expect(await backend.invalidate(['page:old'])).toBe(0);
      expect(await backend.invalidate(['page:new'])).toBe(1);
      expect(backend.byTag.size).toBe(0);
    });

    test('the tag index forgets an entry dropped to make room', async () => {
      const backend = new MemoryCacheBackend(20);
      await backend.set('a', entry('aaaaaaaa'), ['t:a']);
      await backend.set('b', entry('bbbbbbbb'), ['t:b']);

      expect(await backend.get('a')).toBeUndefined();
      expect([...backend.byTag.keys()]).toEqual(['t:b']);
      expect(await backend.invalidate(['t:a'])).toBe(0);
    });

    test('tags count against the size, once each', async () => {
      const backend = new MemoryCacheBackend(100);
      await backend.set('a', entry('aaaa'), ['page:x', 'page:x', 'tree']);

      expect(backend.size).toBe(4 + 6 + 4);
      await backend.invalidate(['tree']);
      expect(backend.size).toBe(0);
    });

    test('clear empties the tag index', async () => {
      const backend = new MemoryCacheBackend(100);
      await backend.set('a', entry('a'), ['page:a']);
      await backend.clear();

      expect(await backend.status()).toEqual({ entries: 0, tags: 0, size: 0, maxSize: 100 });
    });
  });
});
