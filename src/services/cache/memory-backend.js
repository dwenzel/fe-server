/**
 * A cache backend that keeps entries in memory, up to a total size of their bodies, compressed
 * copies and tags included. When an entry does not fit, the entries used least recently are
 * dropped first; an entry larger than the whole limit is not kept.
 *
 * Backend interface (asynchronous, so that a networked backend fits):
 *   get(key)                the entry, or undefined
 *   set(key, entry, tags)   keeps or replaces it with its tags (optional); entry.body is a string
 *                           or a Buffer
 *   invalidate(tags)        removes every entry that has one of the tags; the number removed
 *   clear()                 removes all entries; the number removed
 *   status()                { entries, tags, size, maxSize }
 */
export class MemoryCacheBackend {
  /**
   * @param {number} maxSize - bytes of bodies kept at most
   */
  constructor(maxSize) {
    this.maxSize = maxSize;
    this.entries = new Map(); // key -> { entry, tags, size }, in order of use, least recent first
    this.byTag = new Map(); // tag -> Set of keys
    this.size = 0;
  }

  /** Bytes of an entry's body, and of the bodies of its compressed copies (entry.encoded), if any. */
  static sizeOf(entry) {
    const bytes = body => (Buffer.isBuffer(body) ? body.length : Buffer.byteLength(String(body)));
    return Object.values(entry.encoded || {}).reduce((size, copy) => size + bytes(copy.body), bytes(entry.body));
  }

  /** Bytes counted for the tags of an entry: their text, roughly what the tag index holds for it. */
  static sizeOfTags(tags) {
    return tags.reduce((size, tag) => size + tag.length, 0);
  }

  async get(key) {
    const kept = this.entries.get(key);
    if (kept === undefined) {
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, kept);
    return kept.entry;
  }

  async set(key, entry, tags = []) {
    this.remove(key);
    const unique = [...new Set(tags)];
    const size = MemoryCacheBackend.sizeOf(entry) + MemoryCacheBackend.sizeOfTags(unique);
    if (size > this.maxSize) {
      return;
    }
    for (const oldest of this.entries.keys()) {
      if (this.size + size <= this.maxSize) {
        break;
      }
      this.remove(oldest);
    }
    this.entries.set(key, { entry, tags: unique, size });
    this.size += size;
    for (const tag of unique) {
      if (!this.byTag.has(tag)) {
        this.byTag.set(tag, new Set());
      }
      this.byTag.get(tag).add(key);
    }
  }

  async invalidate(tags) {
    const keys = new Set();
    for (const tag of tags) {
      for (const key of this.byTag.get(tag) || []) {
        keys.add(key);
      }
    }
    for (const key of keys) {
      this.remove(key);
    }
    return keys.size;
  }

  async clear() {
    const removed = this.entries.size;
    this.entries.clear();
    this.byTag.clear();
    this.size = 0;
    return removed;
  }

  async status() {
    return { entries: this.entries.size, tags: this.byTag.size, size: this.size, maxSize: this.maxSize };
  }

  remove(key) {
    const kept = this.entries.get(key);
    if (kept === undefined) {
      return;
    }
    this.entries.delete(key);
    this.size -= kept.size;
    for (const tag of kept.tags) {
      const keys = this.byTag.get(tag);
      keys.delete(key);
      if (keys.size === 0) {
        this.byTag.delete(tag);
      }
    }
  }
}
