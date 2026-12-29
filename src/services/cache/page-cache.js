/**
 * Keeps rendered page responses between requests, in a backend (see memory-backend.js).
 *
 * - An entry carries the tags of what its rendering read (see dependencies.js). A content write
 *   removes the entries that share a tag with it, or all of them for a change of the page tree
 *   (see change-tags.js); activating a template set removes all of them.
 * - An entry expires after the lifetime, and at the latest when the day changes in the server's
 *   time zone, so content that depends on the day is rendered again.
 * - A response rendered while a write it depends on happened is not stored. Writes are numbered
 *   and logged with their tags; a request notes the number when it starts, and its response is
 *   stored only if no later write removes everything or shares a tag with it. The log keeps the
 *   last writes only; a response that started before them is not stored.
 * - An entry may hold compressed copies of its body, one per encoding (see middleware/pageCache.js).
 *   They belong to the entry: they are removed, expire and are dropped with it.
 */
import { configuredTimeZone, dateInTimeZone } from '../../config/time.js';

/** Writes kept in the log, enough for every request in flight under any sensible load. */
export const WRITE_LOG_SIZE = 10000;

export class PageCache {
  /**
   * @param {Object} backend - get(key), set(key, entry, tags), invalidate(tags), clear(), status()
   * @param {Object} options
   * @param {number} options.lifetime - seconds an entry is kept at most
   * @param {function(): Date} [options.clock]
   * @param {function(): string} [options.timeZone] - default the configured one
   * @param {number} [options.logSize] - writes kept in the log
   * @param {Object} [options.logger] - reports each write at level debug
   */
  constructor(backend, { lifetime, clock = () => new Date(), timeZone = configuredTimeZone, logSize = WRITE_LOG_SIZE, logger = null }) {
    this.backend = backend;
    this.lifetime = lifetime;
    this.clock = clock;
    this.timeZone = timeZone;
    this.logSize = logSize;
    this.logger = logger;
    // The number of the last write; a request notes it when it starts
    this.sequence = 0;
    // The last writes, oldest first: { all, tags: Set }; the last one has the number this.sequence
    this.writes = [];
    this.versions = 0;
    this.lastWrite = null;
  }

  /** The key of a response: its format and path. */
  static key(format, path) {
    return `${format}:${path}`;
  }

  /**
   * @returns {Promise<{ body: string|Buffer, contentType: string, policy: string|null|undefined, lifetime: number|undefined, keepFor: number|undefined, encoded: Object<string, { body: Buffer, etag: string }>, version: number }|undefined>}
   *   a kept response that has not expired, with its compressed copies by encoding; keepFor: for a
   *   response kept for a limited time, the whole seconds left
   */
  async lookup(key) {
    const entry = await this.backend.get(key);
    if (entry === undefined) {
      return undefined;
    }
    const now = this.clock();
    if (now.getTime() >= entry.expiresAt || dateInTimeZone(now, this.timeZone()) !== entry.day) {
      return undefined;
    }
    const keepFor = entry.limited ? Math.floor((entry.expiresAt - now.getTime()) / 1000) : undefined;
    return { body: entry.body, contentType: entry.contentType, policy: entry.policy, lifetime: entry.lifetime, keepFor, encoded: entry.encoded || {}, version: entry.version };
  }

  /**
   * Whether no write since a request started can have changed what it read.
   * @param {number} started - this.sequence when the request started
   * @param {Set<string>|Array<string>} tags - what the request read
   */
  unchangedSince(started, tags) {
    const since = this.sequence - started;
    if (since === 0) {
      return true;
    }
    if (since < 0 || since > this.writes.length) {
      return false;
    }
    const read = tags instanceof Set ? tags : new Set(tags);
    for (const write of this.writes.slice(this.writes.length - since)) {
      if (write.all || [...write.tags].some(tag => read.has(tag))) {
        return false;
      }
    }
    return true;
  }

  /**
   * Keeps a response with its tags, unless a write since the request started can have changed it.
   * @param {string} key
   * @param {{ body: string|Buffer, contentType: string, policy?: string|null, lifetime?: number, keepFor?: number }} response - policy:
   *   the Content Security Policy of the page, without report target (see middleware/contentSecurityPolicy.js);
   *   lifetime: the seconds the page or view lets browsers keep it (middleware/clientCache.js);
   *   keepFor: the seconds it may be kept at most, such as a record page's until its endpoint answer
   *   expires; 0 keeps nothing
   * @param {number} started - this.sequence when the request started
   * @param {Set<string>|Array<string>} [tags] - what its rendering read
   * @returns {Promise<boolean>} whether it was kept
   */
  async store(key, response, started, tags = []) {
    if (!this.unchangedSince(started, tags) || response.keepFor === 0) {
      return false;
    }
    const limited = Number.isInteger(response.keepFor) && response.keepFor < this.lifetime;
    const now = this.clock();
    this.versions += 1;
    const list = [...tags];
    await this.backend.set(key, {
      body: response.body,
      contentType: response.contentType,
      policy: response.policy ?? null,
      lifetime: response.lifetime,
      day: dateInTimeZone(now, this.timeZone()),
      expiresAt: now.getTime() + (limited ? response.keepFor : this.lifetime) * 1000,
      limited,
      version: this.versions,
      tags: list
    }, list);
    return true;
  }

  /**
   * Adds a compressed copy to a kept entry, unless the entry is gone or was replaced.
   * @param {string} key
   * @param {string} encoding - e.g. br or gzip
   * @param {{ body: Buffer, etag: string }} copy
   * @param {number} version - the version of the entry the copy was made from, see lookup
   */
  async addCopy(key, encoding, copy, version) {
    const entry = await this.backend.get(key);
    if (entry === undefined || entry.version !== version) {
      return;
    }
    await this.backend.set(key, { ...entry, encoded: { ...entry.encoded, [encoding]: copy } }, entry.tags || []);
  }

  /**
   * Removes the entries a write can have changed, and logs the write for requests in flight.
   * @param {{ all: boolean, tags: Array<string> }} change - see change-tags.js
   * @param {string} [cause] - for the status and the log, e.g. the write method
   * @returns {Promise<number>} the number of entries removed
   */
  async invalidate({ all, tags }, cause = 'write') {
    this.sequence += 1;
    this.writes.push({ all, tags: new Set(tags) });
    if (this.writes.length > this.logSize) {
      this.writes.splice(0, this.writes.length - this.logSize);
    }
    const removed = all ? await this.backend.clear() : await this.backend.invalidate(tags);
    this.lastWrite = { cause, all, tags: all ? 0 : tags.length, removed: removed ?? 0 };
    if (this.logger) {
      this.logger.debug(`Page cache: ${cause} removed ${removed ?? 0} entries (${all ? 'all' : `${tags.length} tags`})`);
    }
    return removed ?? 0;
  }

  /** Removes every entry, e.g. when a template set is activated. */
  async clear(cause = 'clear') {
    return this.invalidate({ all: true, tags: [] }, cause);
  }

  /**
   * @returns {Promise<{ entries: number, tags: number, size: number, maxSize: number, writes: number, lastWrite: Object|null }>}
   *   the backend's figures, the number of writes so far and what the last one removed
   */
  async status() {
    const backend = typeof this.backend.status === 'function' ? await this.backend.status() : {};
    return { ...backend, writes: this.sequence, lastWrite: this.lastWrite };
  }
}
