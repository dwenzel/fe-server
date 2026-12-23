/**
 * Unit tests for the search worker and the search service
 */
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { SearchWorker } from '../../../../src/services/search/search-worker.js';
import { SearchService } from '../../../../src/services/search/search-service.js';
import { MemorySearchQueue } from '../../../../src/services/search/search-queue.js';
import { SearchEngine, SearchUnavailable } from '../../../../src/services/search/engines/search-engine.js';

const pdf = 'a'.repeat(64);

/** An engine that keeps documents in a map and fails while `down` is set. */
class FakeEngine extends SearchEngine {
  constructor({ extraction = false } = {}) {
    super();
    this.documents = new Map();
    this.extracted = [];
    this.down = false;
    this.extraction = extraction;
    this.calls = [];
  }

  features() {
    return { stemming: false, extraction: this.extraction, facets: true, highlighting: true };
  }

  async health() {
    return this.down ? { ok: false, problem: 'connect ECONNREFUSED http://solr:8983/solr/x' } : { ok: true };
  }

  check(name) {
    this.calls.push(name);
    if (this.down) {
      throw new SearchUnavailable(`${name}: engine down`);
    }
  }

  async upsert(documents) {
    this.check('upsert');
    documents.forEach(document => this.documents.set(document.key, document));
  }

  async remove(keys) {
    this.check('remove');
    keys.forEach(key => this.documents.delete(key));
  }

  async removeAllExcept(keys) {
    this.check('removeAllExcept');
    [...this.documents.keys()].filter(key => !keys.includes(key)).forEach(key => this.documents.delete(key));
  }

  async extract(file, document) {
    this.check('extract');
    this.extracted.push(file.path);
    this.documents.set(document.key, document);
  }

  async query(request) {
    this.check('query');
    return { total: 0, hits: [], counts: {}, request };
  }
}

/** A builder over plain maps of documents by id; files listed by documents have documents too. */
function builderOf({ pages = {}, items = {}, files = {} }) {
  return {
    pageDocument: async id => pages[id] || null,
    itemDocument: async id => items[id] || null,
    fileDocument: async digest => files[digest] || null
  };
}

const page = (id, values = {}) => ({ key: `page:${id}`, kind: 'page', id, type: 'article', files: [], ...values });

describe('Search worker', () => {
  let queue;
  let engine;
  let content;
  let worker;
  let logger;

  beforeEach(() => {
    queue = new MemorySearchQueue({ clock: () => now });
    engine = new FakeEngine();
    content = { pages: {}, items: {}, files: {} };
    logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
    worker = new SearchWorker({
      queue,
      engine,
      builder: () => builderOf(content),
      repository: {
        listPages: async () => Object.keys(content.pages).concat(['not-indexed']).map(id => ({ id })),
        listItems: async () => Object.keys(content.items).map(id => ({ id }))
      },
      files: { get: digest => ({ digest, type: 'application/pdf', path: `/files/${digest}` }) },
      batchSize: 2,
      logger
    });
    now = 1000;
  });

  let now;

  test('builds and sends queued documents, removes those of content that is gone or not indexed', async () => {
    content.pages.a = page('a', { title: 'A' });
    engine.documents.set('page:gone', page('gone'));
    engine.documents.set('item:old', { key: 'item:old' });
    queue.enqueue('page:a', 'upsert');
    queue.enqueue('page:gone', 'upsert');
    queue.enqueue('item:old', 'delete');

    expect(await worker.runOnce()).toBe(2);
    expect(await worker.runOnce()).toBe(1);

    expect([...engine.documents.keys()]).toEqual(['page:a']);
    expect(queue.stats().pending).toBe(0);
  });

  test('a failure keeps the entries for a later attempt; they are sent when the engine is back', async () => {
    content.pages.a = page('a');
    queue.enqueue('page:a', 'upsert');
    engine.down = true;

    await worker.runOnce();
    expect(queue.stats()).toMatchObject({ pending: 1, lastError: { key: 'page:a', message: 'upsert: engine down' } });
    expect(logger.warn).toHaveBeenCalledWith('Search: sending page:a failed: upsert: engine down');

    engine.down = false;
    expect(await worker.runOnce()).toBe(0);
    now += 5000;
    await worker.runOnce();

    expect(engine.documents.has('page:a')).toBe(true);
    expect(queue.stats()).toEqual({ pending: 0, oldest: null, lastError: null });
  });

  test('a document that cannot be built fails alone', async () => {
    content.pages.b = page('b');
    queue.enqueue('page:a', 'upsert');
    queue.enqueue('page:b', 'upsert');
    const builder = builderOf(content);
    worker.builder = () => ({ ...builder, pageDocument: async id => { if (id === 'a') { throw new Error('broken data'); } return builder.pageDocument(id); } });

    await worker.runOnce();

    expect(engine.documents.has('page:b')).toBe(true);
    expect(queue.stats()).toMatchObject({ pending: 1, lastError: { key: 'page:a', message: 'broken data' } });
  });

  test('queues the files a document lists now and listed before; a file document is sent, or removed when nothing lists it', async () => {
    content.pages.a = page('a', { files: [{ digest: pdf, address: `/files/${pdf}/a.pdf` }] });
    content.files[pdf] = { key: `file:${pdf}`, kind: 'file', id: pdf, files: [] };
    queue.enqueue('page:a', 'upsert');

    await worker.runOnce();
    expect(queue.due(10).map(entry => entry.key)).toEqual([`file:${pdf}`]);
    await worker.runOnce();
    expect(engine.documents.has(`file:${pdf}`)).toBe(true);
    expect(queue.listed('page:a')).toEqual([pdf]);

    content.pages.a = page('a');
    delete content.files[pdf];
    queue.enqueue('page:a', 'upsert');
    await worker.runOnce();
    expect(queue.listed('page:a')).toEqual([]);
    await worker.runOnce();

    expect(engine.documents.has(`file:${pdf}`)).toBe(false);
  });

  test('an engine that extracts text receives the stored file with its document', async () => {
    engine.extraction = true;
    content.files[pdf] = { key: `file:${pdf}`, kind: 'file', id: pdf, files: [] };
    queue.enqueue(`file:${pdf}`, 'upsert');

    await worker.runOnce();

    expect(engine.extracted).toEqual([`/files/${pdf}`]);
    expect(engine.calls).toEqual(['extract']);
  });

  test('a rebuild sends every document in batches and removes all others', async () => {
    content.pages.a = page('a', { files: [{ digest: pdf, address: '' }] });
    content.pages.b = page('b');
    content.pages.c = page('c');
    content.items.n = { key: 'item:n', kind: 'item', id: 'n', files: [] };
    content.files[pdf] = { key: `file:${pdf}`, kind: 'file', id: pdf, files: [] };
    engine.documents.set('page:stale', page('stale'));
    queue.setListed('page:stale', ['b'.repeat(64)]);
    queue.enqueue('all', 'upsert');
    queue.enqueue('page:a', 'upsert');

    await worker.runOnce();

    expect([...engine.documents.keys()].sort()).toEqual([`file:${pdf}`, 'item:n', 'page:a', 'page:b', 'page:c']);
    expect(engine.calls).toEqual(['upsert', 'upsert', 'upsert', 'removeAllExcept']);
    expect(queue.listed('page:stale')).toEqual([]);
    expect(queue.listed('page:a')).toEqual([pdf]);
    expect(queue.due(10).map(entry => entry.key)).toEqual(['page:a']);
    expect(logger.info).toHaveBeenCalledWith('Search: rebuilt the index: 5 documents');
  });

  test('a failed rebuild is retried as a whole', async () => {
    content.pages.a = page('a');
    queue.enqueue('all', 'upsert');
    engine.down = true;

    await worker.runOnce();
    engine.down = false;
    now += 5000;
    await worker.runOnce();

    expect([...engine.documents.keys()]).toEqual(['page:a']);
    expect(queue.stats().pending).toBe(0);
  });

  test('takes nothing while search is off', async () => {
    queue.enqueue('page:a', 'upsert');
    worker.builder = () => null;

    expect(await worker.runOnce()).toBe(0);
    expect(queue.stats().pending).toBe(1);
  });

  test('the loop runs until it is stopped', async () => {
    jest.useFakeTimers();
    try {
      content.pages.a = page('a');
      queue.enqueue('page:a', 'upsert');
      worker.start();
      await jest.advanceTimersByTimeAsync(10);
      expect(engine.documents.has('page:a')).toBe(true);

      await worker.stop();
      content.pages.b = page('b');
      queue.enqueue('page:b', 'upsert');
      await jest.advanceTimersByTimeAsync(5000);
      expect(engine.documents.has('page:b')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Search service', () => {
  const settings = { engine: 'sqlite', timeout: 2000, maxQueryLength: 200, maxPageSize: 50, batchSize: 50 };
  const section = { filters: ['category'], pages: { article: { fields: { teaser: 'summary' } } } };
  const pages = { ancestorsOf: async () => [], pathOf: async () => '/' };
  let engine;
  let service;

  beforeEach(() => {
    engine = new FakeEngine();
    service = new SearchService({ settings, repository: { childrenOf: async () => [] }, engine });
  });

  test('is active with an engine and a search section; the first activation queues a rebuild', () => {
    expect(service.isActive()).toBe(false);

    service.activate(section, pages);

    expect(service.isActive()).toBe(true);
    expect(service.queue.due(10).map(entry => entry.key)).toEqual(['all']);
  });

  test('activating the same section again queues nothing; a changed section or engine queues a rebuild', () => {
    service.activate(section, pages);
    service.queue.due(10).forEach(entry => service.queue.done(entry));

    service.activate(JSON.parse(JSON.stringify(section)), pages);
    expect(service.queue.stats().pending).toBe(0);

    service.activate({ ...section, filters: [] }, pages);
    expect(service.queue.stats().pending).toBe(1);
    service.queue.due(10).forEach(entry => service.queue.done(entry));

    service.settings = { ...settings, engine: 'solr', solr: { url: 'http://solr/solr/x' } };
    service.activate({ ...section, filters: [] }, pages);
    expect(service.queue.stats().pending).toBe(1);
  });

  test('a set without a search section turns search off; adding it again rebuilds', () => {
    service.activate(section, pages);
    service.queue.due(10).forEach(entry => service.queue.done(entry));

    service.activate(undefined, pages);
    expect(service.isActive()).toBe(false);
    expect(service.rebuild()).toBe(false);

    service.activate(section, pages);
    expect(service.queue.due(10).map(entry => entry.key)).toEqual(['all']);
  });

  test('without an engine nothing is active, queued or started', async () => {
    const off = new SearchService({ settings: { ...settings, engine: 'off' }, repository: {} });
    off.activate(section, pages);

    expect(off.isActive()).toBe(false);
    expect(off.worker).toBeNull();
    await off.start();
    await expect(off.query({ text: 'x' })).rejects.toThrow(SearchUnavailable);
    expect(await off.status()).toMatchObject({ engine: 'off', active: false, features: null, health: null, pending: 0 });
  });

  test('queries carry the filter names of the section', async () => {
    service.activate(section, pages);

    const answer = await service.query({ text: 'heat', page: 1, size: 10 });

    expect(answer.request).toEqual({ text: 'heat', page: 1, size: 10, filterNames: ['category'] });
  });

  test('reports engine, features, health, backlog and last error without addresses', async () => {
    service.activate(section, pages);
    engine.down = true;

    const status = await service.status();

    expect(status).toMatchObject({
      engine: 'sqlite',
      active: true,
      features: { stemming: false, extraction: false, facets: true, highlighting: true },
      health: { ok: false, problem: 'connect ECONNREFUSED (address)' },
      pending: 1,
      oldest: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      lastError: null,
      lastRun: null
    });
  });

  test('the last error is reported without the addresses it names', async () => {
    service.activate(section, pages);
    const [entry] = service.queue.due(10);
    service.queue.failed(entry, new Error('fetch failed: http://user@solr:8983/solr/x/update'));

    expect((await service.status()).lastError).toEqual({ key: 'all', message: 'fetch failed: (address)' });
  });

  test('a rebuild is queued on request while search is active', () => {
    service.activate(section, pages);
    service.queue.due(10).forEach(entry => service.queue.done(entry));

    expect(service.rebuild()).toBe(true);
    expect(service.queue.due(10).map(entry => entry.key)).toEqual(['all']);
  });
});
