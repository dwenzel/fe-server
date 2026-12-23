/**
 * The queue of search index updates: one entry per document key (`page:<id>`, `item:<id>`,
 * `file:<digest>`, or `all` for a rebuild) with the operation to send (`upsert` or `delete`).
 *
 * - A new entry for a key replaces the old one and is due at once, so only the latest state is sent.
 * - An entry taken for sending is finished or failed by its sequence number: if it was replaced in
 *   the meantime, finishing it leaves the newer entry, and failing it does not postpone the newer one.
 * - A failure raises the attempts and postpones the entry: 5 s, doubling, at most 10 min. Entries
 *   are never dropped.
 *
 * The queue also keeps the files each content document listed when it was last sent (so that the
 * documents of files it no longer lists are updated) and small values of the search state, such as
 * the fingerprint of the search section.
 *
 * SqliteSearchQueue keeps the entries in the content database, so they survive a restart;
 * MemorySearchQueue keeps them in memory, for the memory repository and tests.
 */

export const FIRST_RETRY = 5000;
export const LONGEST_RETRY = 10 * 60 * 1000;

/** Milliseconds to wait after the given number of failed attempts. */
export function retryDelay(attempts) {
  return Math.min(FIRST_RETRY * 2 ** Math.max(0, attempts - 1), LONGEST_RETRY);
}

const OPERATIONS = ['upsert', 'delete'];

function checkOperation(operation) {
  if (!OPERATIONS.includes(operation)) {
    throw new Error(`unknown search queue operation "${operation}"`);
  }
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS search_queue (
    key TEXT PRIMARY KEY,
    operation TEXT NOT NULL,
    seq INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    queued_at INTEGER NOT NULL,
    next_at INTEGER NOT NULL,
    last_error TEXT
  ) STRICT;
  CREATE INDEX IF NOT EXISTS search_queue_due ON search_queue (next_at, seq);
  CREATE TABLE IF NOT EXISTS search_state (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS search_listed (
    key TEXT NOT NULL,
    digest TEXT NOT NULL,
    PRIMARY KEY (key, digest)
  ) STRICT;
`;

export class SqliteSearchQueue {
  /**
   * @param {Object} options
   * @param {import('node:sqlite').DatabaseSync} options.db - the content database
   * @param {function(): number} [options.clock] - milliseconds
   */
  constructor({ db, clock = () => Date.now() }) {
    this.db = db;
    this.clock = clock;
    db.exec(SCHEMA);
    const row = db.prepare('SELECT max(seq) AS seq FROM search_queue').get();
    this.seq = row && row.seq ? row.seq : 0;
  }

  /** Queues an operation for a key, replacing any entry of that key. */
  enqueue(key, operation) {
    checkOperation(operation);
    const now = this.clock();
    this.seq += 1;
    this.db.prepare(`
      INSERT INTO search_queue (key, operation, seq, attempts, queued_at, next_at, last_error)
      VALUES (?, ?, ?, 0, ?, ?, NULL)
      ON CONFLICT (key) DO UPDATE SET operation = excluded.operation, seq = excluded.seq, attempts = 0,
        queued_at = excluded.queued_at, next_at = excluded.next_at, last_error = NULL
    `).run(key, operation, this.seq, now, now);
  }

  /** Entries due now, those waiting longest first: [{ key, operation, seq, attempts }]. */
  due(limit) {
    return this.db.prepare('SELECT key, operation, seq, attempts FROM search_queue WHERE next_at <= ? ORDER BY next_at, seq LIMIT ?')
      .all(this.clock(), limit)
      .map(row => ({ key: row.key, operation: row.operation, seq: row.seq, attempts: row.attempts }));
  }

  /** Removes an entry that was sent, unless it was replaced since it was taken. */
  done(entry) {
    this.db.prepare('DELETE FROM search_queue WHERE key = ? AND seq = ?').run(entry.key, entry.seq);
  }

  /** Postpones an entry that could not be sent, unless it was replaced since it was taken. */
  failed(entry, error) {
    const attempts = entry.attempts + 1;
    this.db.prepare('UPDATE search_queue SET attempts = ?, next_at = ?, last_error = ? WHERE key = ? AND seq = ?')
      .run(attempts, this.clock() + retryDelay(attempts), String(error && error.message ? error.message : error), entry.key, entry.seq);
  }

  /** { pending, oldest: milliseconds of the oldest entry or null, lastError: of the latest failed entry or null } */
  stats() {
    const counts = this.db.prepare('SELECT count(*) AS pending, min(queued_at) AS oldest FROM search_queue').get();
    const failing = this.db.prepare('SELECT key, last_error FROM search_queue WHERE last_error IS NOT NULL ORDER BY next_at DESC LIMIT 1').get();
    return {
      pending: counts.pending,
      oldest: counts.oldest === null ? null : counts.oldest,
      lastError: failing ? { key: failing.key, message: failing.last_error } : null
    };
  }

  /** A stored value of the search state, such as the fingerprint of the search section, or null. */
  getState(name) {
    const row = this.db.prepare('SELECT value FROM search_state WHERE name = ?').get(name);
    return row ? row.value : null;
  }

  setState(name, value) {
    this.db.prepare('INSERT INTO search_state (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value')
      .run(name, value);
  }

  /** The digests of the files a content document listed when it was last sent. */
  listed(key) {
    return this.db.prepare('SELECT digest FROM search_listed WHERE key = ? ORDER BY digest').all(key).map(row => row.digest);
  }

  /** Records the files a content document listed as it was sent; none removes the record. */
  setListed(key, digests) {
    this.db.prepare('DELETE FROM search_listed WHERE key = ?').run(key);
    const insert = this.db.prepare('INSERT OR IGNORE INTO search_listed (key, digest) VALUES (?, ?)');
    digests.forEach(digest => insert.run(key, digest));
  }

  /** Forgets every record of listed files, before a rebuild records them anew. */
  resetListed() {
    this.db.exec('DELETE FROM search_listed');
  }
}

export class MemorySearchQueue {
  /**
   * @param {Object} [options]
   * @param {function(): number} [options.clock] - milliseconds
   */
  constructor({ clock = () => Date.now() } = {}) {
    this.clock = clock;
    this.entries = new Map();
    this.state = new Map();
    this.listedFiles = new Map();
    this.seq = 0;
  }

  enqueue(key, operation) {
    checkOperation(operation);
    const now = this.clock();
    this.seq += 1;
    this.entries.set(key, { key, operation, seq: this.seq, attempts: 0, queuedAt: now, nextAt: now, lastError: null });
  }

  due(limit) {
    const now = this.clock();
    return [...this.entries.values()]
      .filter(entry => entry.nextAt <= now)
      .sort((a, b) => a.nextAt - b.nextAt || a.seq - b.seq)
      .slice(0, limit)
      .map(({ key, operation, seq, attempts }) => ({ key, operation, seq, attempts }));
  }

  done(entry) {
    const stored = this.entries.get(entry.key);
    if (stored && stored.seq === entry.seq) {
      this.entries.delete(entry.key);
    }
  }

  failed(entry, error) {
    const stored = this.entries.get(entry.key);
    if (!stored || stored.seq !== entry.seq) {
      return;
    }
    stored.attempts = entry.attempts + 1;
    stored.nextAt = this.clock() + retryDelay(stored.attempts);
    stored.lastError = String(error && error.message ? error.message : error);
  }

  stats() {
    const entries = [...this.entries.values()];
    const failing = entries.filter(entry => entry.lastError !== null).sort((a, b) => b.nextAt - a.nextAt)[0];
    return {
      pending: entries.length,
      oldest: entries.length ? Math.min(...entries.map(entry => entry.queuedAt)) : null,
      lastError: failing ? { key: failing.key, message: failing.lastError } : null
    };
  }

  getState(name) {
    return this.state.has(name) ? this.state.get(name) : null;
  }

  setState(name, value) {
    this.state.set(name, value);
  }

  listed(key) {
    return [...(this.listedFiles.get(key) || [])].sort();
  }

  setListed(key, digests) {
    if (digests.length) {
      this.listedFiles.set(key, new Set(digests));
    } else {
      this.listedFiles.delete(key);
    }
  }

  resetListed() {
    this.listedFiles.clear();
  }
}
