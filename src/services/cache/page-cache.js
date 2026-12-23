/**
 * Keeps rendered page responses between requests, in a backend (see memory-backend.js).
 *
 * - Every content write clears the whole cache (see changeNotifyingRepository).
 * - An entry expires after the lifetime, and at the latest when the day changes in the server's
 *   time zone, so content that depends on the day is rendered again.
 * - A response rendered while the cache was cleared is not stored: a request notes the generation
 *   when it starts, and a clear raises it.
 * - An entry may hold compressed copies of its body, one per encoding (see middleware/pageCache.js).
 *   They belong to the entry: they are cleared, expire and are dropped with it.
 */
import { configuredTimeZone, dateInTimeZone } from '../../config/time.js';

export class PageCache {
  /**
   * @param {Object} backend - get(key), set(key, entry), clear()
   * @param {Object} options
   * @param {number} options.lifetime - seconds an entry is kept at most
   * @param {function(): Date} [options.clock]
   * @param {function(): string} [options.timeZone] - default the configured one
   */
  constructor(backend, { lifetime, clock = () => new Date(), timeZone = configuredTimeZone }) {
    this.backend = backend;
    this.lifetime = lifetime;
    this.clock = clock;
    this.timeZone = timeZone;
    this.generation = 0;
  }

  /** The key of a response: its format and path. */
  static key(format, path) {
    return `${format}:${path}`;
  }

  /**
   * @returns {Promise<{ body: string|Buffer, contentType: string, encoded: Object<string, { body: Buffer, etag: string }> }|undefined>}
   *   a kept response that has not expired, with its compressed copies by encoding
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
    return { body: entry.body, contentType: entry.contentType, encoded: entry.encoded || {} };
  }

  /**
   * Keeps a response, unless the cache was cleared since the request started.
   * @param {string} key
   * @param {{ body: string|Buffer, contentType: string }} response
   * @param {number} generation - this.generation when the request started
   */
  async store(key, response, generation) {
    if (generation !== this.generation) {
      return;
    }
    const now = this.clock();
    await this.backend.set(key, {
      body: response.body,
      contentType: response.contentType,
      day: dateInTimeZone(now, this.timeZone()),
      expiresAt: now.getTime() + this.lifetime * 1000
    });
  }

  /**
   * Adds a compressed copy to a kept entry, unless the cache was cleared since the request started
   * or the entry is gone.
   * @param {string} key
   * @param {string} encoding - e.g. br or gzip
   * @param {{ body: Buffer, etag: string }} copy
   * @param {number} generation - this.generation when the request started
   */
  async addCopy(key, encoding, copy, generation) {
    if (generation !== this.generation) {
      return;
    }
    const entry = await this.backend.get(key);
    if (entry === undefined || generation !== this.generation) {
      return;
    }
    await this.backend.set(key, { ...entry, encoded: { ...entry.encoded, [encoding]: copy } });
  }

  async clear() {
    this.generation += 1;
    await this.backend.clear();
  }
}
