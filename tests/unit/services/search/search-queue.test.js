/**
 * Unit tests for the queue of search index updates
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { SqliteSearchQueue, MemorySearchQueue, retryDelay } from '../../../../src/services/search/search-queue.js';

const SECOND = 1000;

describe.each([
  ['SQLite', clock => new SqliteSearchQueue({ db: new DatabaseSync(':memory:'), clock })],
  ['memory', clock => new MemorySearchQueue({ clock })]
])('Search queue (%s)', (name, create) => {
  let now;
  let queue;

  beforeEach(() => {
    now = 1_000_000;
    queue = create(() => now);
  });

  test('entries are due at once, those waiting longest first', () => {
    queue.enqueue('page:a', 'upsert');
    now += 1;
    queue.enqueue('item:b', 'delete');

    expect(queue.due(10)).toEqual([
      { key: 'page:a', operation: 'upsert', seq: expect.any(Number), attempts: 0 },
      { key: 'item:b', operation: 'delete', seq: expect.any(Number), attempts: 0 }
    ]);
    expect(queue.due(1).map(entry => entry.key)).toEqual(['page:a']);
  });

  test('a new entry for a key replaces the old one', () => {
    queue.enqueue('page:a', 'upsert');
    queue.enqueue('page:b', 'upsert');
    now += 1;
    queue.enqueue('page:a', 'delete');

    expect(queue.due(10).map(entry => [entry.key, entry.operation])).toEqual([['page:b', 'upsert'], ['page:a', 'delete']]);
    expect(queue.stats().pending).toBe(2);
  });

  test('a sent entry is removed, unless it was replaced since it was taken', () => {
    queue.enqueue('page:a', 'upsert');
    queue.enqueue('page:b', 'upsert');
    const [first, second] = queue.due(10);

    queue.done(first);
    queue.enqueue('page:b', 'upsert');
    queue.done(second);

    expect(queue.due(10).map(entry => entry.key)).toEqual(['page:b']);
  });

  test('a failed entry is retried after 5 s, doubling to at most 10 min, and never dropped', () => {
    queue.enqueue('page:a', 'upsert');

    queue.failed(queue.due(10)[0], new Error('connection refused'));
    expect(queue.due(10)).toEqual([]);
    expect(queue.stats()).toEqual({ pending: 1, oldest: 1_000_000, lastError: { key: 'page:a', message: 'connection refused' } });

    now += 5 * SECOND;
    const retried = queue.due(10)[0];
    expect(retried.attempts).toBe(1);
    queue.failed(retried, new Error('timeout'));
    now += 9 * SECOND;
    expect(queue.due(10)).toEqual([]);
    now += 1 * SECOND;
    expect(queue.due(10)[0].attempts).toBe(2);

    for (let attempts = 2; attempts < 20; attempts++) {
      const entry = queue.due(10)[0];
      queue.failed(entry, 'down');
      now += retryDelay(entry.attempts + 1);
    }
    expect(queue.due(10)[0].attempts).toBe(20);
  });

  test('a failure of a replaced entry does not postpone the newer one', () => {
    queue.enqueue('page:a', 'upsert');
    const taken = queue.due(10)[0];
    queue.enqueue('page:a', 'delete');

    queue.failed(taken, new Error('late failure'));

    expect(queue.due(10)).toEqual([{ key: 'page:a', operation: 'delete', seq: expect.any(Number), attempts: 0 }]);
    expect(queue.stats().lastError).toBeNull();
  });

  test('a new entry for a failing key is due at once and clears the error', () => {
    queue.enqueue('page:a', 'upsert');
    queue.failed(queue.due(10)[0], new Error('down'));

    queue.enqueue('page:a', 'upsert');

    expect(queue.due(10)[0].attempts).toBe(0);
    expect(queue.stats().lastError).toBeNull();
  });

  test('refuses an unknown operation', () => {
    expect(() => queue.enqueue('page:a', 'update')).toThrow('unknown search queue operation "update"');
  });

  test('an empty queue reports nothing pending', () => {
    expect(queue.stats()).toEqual({ pending: 0, oldest: null, lastError: null });
  });

  test('keeps the files a content document listed when it was sent', () => {
    const a = 'a'.repeat(64);
    const b = 'b'.repeat(64);
    expect(queue.listed('page:p')).toEqual([]);
    queue.setListed('page:p', [b, a, a]);
    queue.setListed('page:q', [a]);
    expect(queue.listed('page:p')).toEqual([a, b]);

    queue.setListed('page:p', []);
    expect(queue.listed('page:p')).toEqual([]);
    queue.resetListed();
    expect(queue.listed('page:q')).toEqual([]);
  });

  test('keeps state values such as the fingerprint of the search section', () => {
    expect(queue.getState('section')).toBeNull();
    queue.setState('section', 'abc');
    queue.setState('section', 'def');
    expect(queue.getState('section')).toBe('def');
  });
});

describe('Retry delays', () => {
  test('5 s doubling to at most 10 min', () => {
    expect([1, 2, 3, 4, 7, 8, 30].map(retryDelay)).toEqual([5000, 10000, 20000, 40000, 320000, 600000, 600000]);
  });
});

describe('SQLite search queue across restarts', () => {
  let directory;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'search-queue-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  test('entries, attempts and state survive reopening the database; new entries come after them', () => {
    const file = path.join(directory, 'content.sqlite');
    let db = new DatabaseSync(file);
    let queue = new SqliteSearchQueue({ db, clock: () => 1000 });
    queue.enqueue('page:a', 'upsert');
    queue.enqueue('page:b', 'delete');
    queue.failed(queue.due(1)[0], new Error('down'));
    queue.setState('section', 'abc');
    db.close();

    db = new DatabaseSync(file);
    queue = new SqliteSearchQueue({ db, clock: () => 1000 + 5000 });
    queue.enqueue('page:c', 'upsert');

    expect(queue.due(10)).toEqual([
      { key: 'page:b', operation: 'delete', seq: 2, attempts: 0 },
      { key: 'page:a', operation: 'upsert', seq: 1, attempts: 1 },
      { key: 'page:c', operation: 'upsert', seq: 3, attempts: 0 }
    ]);
    expect(queue.getState('section')).toBe('abc');
    db.close();
  });
});
