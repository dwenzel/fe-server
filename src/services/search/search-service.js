/**
 * The full text search of the server: engine, queue, indexer and worker, following the active set.
 *
 * - Search is active when an engine is configured and the active set declares a search section.
 *   While it is not, nothing is queued and queries are unavailable.
 * - On each activation of a set the search section and the engine (kind and address) are
 *   fingerprinted; a fingerprint other than the stored one queues a rebuild, so the first start,
 *   a changed section and a new engine all fill the index anew.
 */
import { createHash } from 'node:crypto';
import { SqliteSearchQueue, MemorySearchQueue } from './search-queue.js';
import { SearchIndexer } from './search-indexer.js';
import { SearchWorker } from './search-worker.js';
import { DocumentBuilder } from './document-builder.js';
import { SqliteSearchEngine } from './engines/sqlite-engine.js';
import { SolrSearchEngine } from './engines/solr-engine.js';
import { SearchUnavailable } from './engines/search-engine.js';

const FINGERPRINT = 'fingerprint';

/** A message of the engine with the addresses it names left out. */
const withoutAddresses = message => String(message).replace(/https?:\/\/\S+/g, '(address)');

/** The engine adapter of the settings, or null when search is off. */
export function engineOf(settings, db) {
  if (settings.engine === 'solr') {
    return new SolrSearchEngine({ url: settings.solr.url, credentials: settings.solr.credentials, timeout: settings.timeout });
  }
  if (settings.engine === 'sqlite') {
    return new SqliteSearchEngine({ db });
  }
  return null;
}

export class SearchService {
  /**
   * @param {Object} options
   * @param {ReturnType<import('../../config/search.js').searchFrom>} options.settings
   * @param {Object} options.repository - the content repository (reads)
   * @param {import('node:sqlite').DatabaseSync} [options.db] - the content database; without it, the queue is kept in memory
   * @param {Object} [options.files] - the store of managed files
   * @param {import('./engines/search-engine.js').SearchEngine|null} [options.engine] - default from the settings
   * @param {Object} [options.logger]
   * @param {number} [options.interval] - milliseconds between rounds of the worker
   */
  constructor({ settings, repository, db = null, files = null, engine, logger = null, interval }) {
    this.settings = settings;
    this.repository = repository;
    this.files = files;
    this.logger = logger;
    this.engine = engine === undefined ? engineOf(settings, db) : engine;
    this.queue = db ? new SqliteSearchQueue({ db }) : new MemorySearchQueue();
    this.section = null;
    this.builder = null;
    this.indexer = new SearchIndexer({ queue: this.queue, repository, active: () => this.isActive(), logger });
    this.worker = this.engine
      ? new SearchWorker({ queue: this.queue, engine: this.engine, builder: () => this.builder, repository, files, batchSize: settings.batchSize, interval, logger })
      : null;
  }

  isActive() {
    return this.engine !== null && this.section !== null;
  }

  /**
   * Follows a newly activated set: its search section, and the page source of its middleware for
   * addresses. Queues a rebuild when the section or the engine changed.
   * @param {Object|undefined} section - the manifest entry `search`
   * @param {Object} pages - ancestorsOf(id), pathOf(id) (see PagesMiddleware)
   */
  activate(section, pages) {
    this.section = section && this.engine ? section : null;
    this.builder = this.section ? new DocumentBuilder({ section, repository: this.repository, pages, files: this.files }) : null;
    if (!this.engine) {
      return;
    }
    if (!this.section) {
      this.queue.setState(FINGERPRINT, '');
      return;
    }
    const fingerprint = createHash('sha256')
      .update(JSON.stringify({ engine: this.settings.engine, url: this.settings.solr ? this.settings.solr.url : null, section }))
      .digest('hex');
    if (this.queue.getState(FINGERPRINT) !== fingerprint) {
      this.queue.enqueue('all', 'upsert');
      this.queue.setState(FINGERPRINT, fingerprint);
      if (this.logger) {
        this.logger.info('Search: the search section or the engine changed; the index is rebuilt');
      }
    }
  }

  /** Called with every content write (see change-notifying-repository.js). */
  changed(change) {
    return this.indexer.changed(change);
  }

  /** Starts the worker and logs whether the engine answers. */
  async start() {
    if (!this.worker) {
      return;
    }
    this.worker.start();
    const health = await this.engine.health();
    if (!health.ok && this.logger) {
      this.logger.warn(`Search: the engine does not answer as expected: ${health.problem}`);
    }
  }

  async stop() {
    if (this.worker) {
      await this.worker.stop();
    }
  }

  /**
   * Queues a rebuild of the whole index.
   * @returns {boolean} false while search is not active
   */
  rebuild() {
    if (!this.isActive()) {
      return false;
    }
    this.queue.enqueue('all', 'upsert');
    return true;
  }

  /** The state of search, for the status route; never contains credentials or addresses. */
  async status() {
    const stats = this.queue.stats();
    const status = {
      engine: this.settings.engine,
      active: this.isActive(),
      features: this.engine ? this.engine.features() : null,
      health: this.engine ? await this.engine.health() : null,
      pending: stats.pending,
      oldest: stats.oldest === null ? null : new Date(stats.oldest).toISOString(),
      lastError: stats.lastError,
      lastRun: this.worker && this.worker.lastRun ? this.worker.lastRun.toISOString() : null
    };
    if (status.health && !status.health.ok) {
      status.health = { ok: false, problem: withoutAddresses(status.health.problem) };
    }
    if (status.lastError) {
      status.lastError = { ...status.lastError, message: withoutAddresses(status.lastError.message) };
    }
    return status;
  }

  /**
   * Runs a query; throws SearchUnavailable while search is not active or the engine fails.
   * @param {Object} request - see search-engine.js
   */
  async query(request) {
    if (!this.isActive()) {
      throw new SearchUnavailable('search is off');
    }
    return this.engine.query({ ...request, filterNames: this.section.filters || [] });
  }
}

export default SearchService;
