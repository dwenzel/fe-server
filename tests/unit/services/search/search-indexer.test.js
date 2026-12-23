/**
 * Unit tests for turning content writes into search queue entries
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { SearchIndexer } from '../../../../src/services/search/search-indexer.js';
import { MemorySearchQueue } from '../../../../src/services/search/search-queue.js';
import { MemoryRepository } from '../../../../src/services/storage/memory-repository.js';
import { notifyingChanges } from '../../../../src/services/storage/change-notifying-repository.js';

describe('Search indexer', () => {
  let queue;
  let repository;
  let active;
  let logger;

  const queued = () => queue.due(100).map(entry => `${entry.operation} ${entry.key}`);

  beforeEach(async () => {
    queue = new MemorySearchQueue();
    active = true;
    logger = { error: jest.fn() };
    const inner = new MemoryRepository();
    let indexer;
    repository = notifyingChanges(inner, change => indexer.changed(change));
    indexer = new SearchIndexer({ queue, repository: inner, active: () => active, logger });
  });

  /** A tree root > a > a1 > a11, root > b, stored before the queue is looked at. */
  async function storeTree() {
    await repository.replacePage({ id: 'root', isRoot: true, slug: '', locale: 'de-DE' }, null);
    await repository.replacePage({ id: 'a', parent: 'root', slug: 'a' }, null);
    await repository.replacePage({ id: 'a1', parent: 'a', slug: 'a1' }, null);
    await repository.replacePage({ id: 'a11', parent: 'a1', slug: 'a11' }, null);
    await repository.replacePage({ id: 'b', parent: 'root', slug: 'b' }, null);
    queue.due(100).forEach(entry => queue.done(entry));
  }

  test('a written page queues its document', async () => {
    await repository.replacePage({ id: 'p', slug: 'p' }, null);

    expect(queued()).toEqual(['upsert page:p']);
  });

  test('a page written with the same place, locale and section queues only itself', async () => {
    await storeTree();

    await repository.replacePage({ id: 'a', parent: 'root', slug: 'a', name: 'New name' }, null);

    expect(queued()).toEqual(['upsert page:a']);
  });

  test.each([
    ['moved', { parent: 'b', slug: 'a' }],
    ['renamed in the address', { parent: 'root', slug: 'renamed' }],
    ['given a locale', { parent: 'root', slug: 'a', locale: 'en-US' }],
    ['made a section start', { parent: 'root', slug: 'a', navigation: { section: true } }]
  ])('a page %s queues its descendants at any depth', async (name, change) => {
    await storeTree();

    await repository.replacePage({ id: 'a', ...change }, null);

    expect(queued().sort()).toEqual(['upsert page:a', 'upsert page:a1', 'upsert page:a11']);
  });

  test('a removed page queues the removal of its document', async () => {
    await storeTree();

    await repository.removePage('a11');

    expect(queued()).toEqual(['delete page:a11']);
  });

  test('independent items queue their document or its removal', async () => {
    await repository.replaceIndependentItem({ item: { id: 'n1', type: 'news', data: {} }, slots: {}, embedded: [] });
    await repository.removeIndependentItem('n1');
    await repository.replaceIndependentItem({ item: { id: 'n2', type: 'news', data: {} }, slots: {}, embedded: [] });

    expect(queued()).toEqual(['delete item:n1', 'upsert item:n2']);
  });

  test('shared documents queue nothing; removing all content queues a rebuild', async () => {
    await repository.putShared('footer', 'de-DE', { text: 'x' });
    await repository.removeShared('footer', 'de-DE');
    expect(queued()).toEqual([]);

    await repository.clear();

    expect(queued()).toEqual(['upsert all']);
  });

  test('nothing is queued while search is off', async () => {
    active = false;

    await repository.replacePage({ id: 'p', slug: 'p' }, null);
    await repository.clear();

    expect(queued()).toEqual([]);
  });

  test('a failure to queue is logged and does not fail the write', async () => {
    queue.enqueue = () => { throw new Error('database locked'); };

    await expect(repository.replacePage({ id: 'p', slug: 'p' }, null)).resolves.not.toThrow();
    expect(logger.error).toHaveBeenCalledWith('Search: could not queue the replacePage write: database locked');
  });
});
