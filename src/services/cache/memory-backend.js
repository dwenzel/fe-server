/**
 * A cache backend that keeps entries in memory, up to a total size of their bodies. When an entry
 * does not fit, the entries used least recently are dropped first; an entry larger than the whole
 * limit is not kept.
 *
 * Backend interface (asynchronous, so that a networked backend fits):
 *   get(key)          the entry, or undefined
 *   set(key, entry)   keeps or replaces it; entry.body is a string or a Buffer
 *   clear()           removes all entries
 */
export class MemoryCacheBackend {
  /**
   * @param {number} maxSize - bytes of bodies kept at most
   */
  constructor(maxSize) {
    this.maxSize = maxSize;
    this.entries = new Map(); // in order of use, least recent first
    this.size = 0;
  }

  static sizeOf(entry) {
    return Buffer.isBuffer(entry.body) ? entry.body.length : Buffer.byteLength(String(entry.body));
  }

  async get(key) {
    const entry = this.entries.get(key);
    if (entry !== undefined) {
      this.entries.delete(key);
      this.entries.set(key, entry);
    }
    return entry;
  }

  async set(key, entry) {
    this.remove(key);
    const size = MemoryCacheBackend.sizeOf(entry);
    if (size > this.maxSize) {
      return;
    }
    for (const oldest of this.entries.keys()) {
      if (this.size + size <= this.maxSize) {
        break;
      }
      this.remove(oldest);
    }
    this.entries.set(key, entry);
    this.size += size;
  }

  async clear() {
    this.entries.clear();
    this.size = 0;
  }

  remove(key) {
    const entry = this.entries.get(key);
    if (entry !== undefined) {
      this.entries.delete(key);
      this.size -= MemoryCacheBackend.sizeOf(entry);
    }
  }
}
