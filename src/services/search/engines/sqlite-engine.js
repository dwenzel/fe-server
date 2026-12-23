/**
 * The built-in search engine: SQLite FTS5 in the content database.
 *
 * - search_docs holds the stored fields of each document, search_fts the indexed text (title,
 *   summary, text; unicode61 with diacritics removed, prefix indexes of 2 and 3 characters), and
 *   search_filters the values of the named filters.
 * - The search text is split into terms; each is passed quoted, so input never becomes query
 *   syntax, and the last one is matched as a prefix. All terms must occur.
 * - Hits are ranked by bm25, the title weighing most. Filters are SQL conditions with bound values;
 *   documents without a locale match every locale.
 * - No stemming and no text extraction from files.
 */
import { SearchEngine, MARK_START, MARK_END, snippetHtml } from './search-engine.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS search_docs (
    rowid INTEGER PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    type TEXT NOT NULL,
    locale TEXT,
    address TEXT,
    section TEXT,
    title TEXT NOT NULL,
    summary TEXT,
    date TEXT,
    image TEXT,
    fields TEXT NOT NULL,
    referrers TEXT
  ) STRICT;
  CREATE INDEX IF NOT EXISTS search_docs_type ON search_docs (type);
  CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5 (
    title, summary, text,
    tokenize = 'unicode61 remove_diacritics 2',
    prefix = '2 3'
  );
  CREATE TABLE IF NOT EXISTS search_filters (
    doc_rowid INTEGER NOT NULL,
    name TEXT NOT NULL,
    value TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS search_filters_doc ON search_filters (doc_rowid);
  CREATE INDEX IF NOT EXISTS search_filters_value ON search_filters (name, value);
`;

/** Weights of title, summary and text in the ranking. */
const WEIGHTS = [10, 3, 1];

/** The terms of a search text as an FTS5 expression: each quoted, the last as a prefix; null if none. */
export function matchExpression(text) {
  const terms = String(text || '')
    .split(/[\s\p{P}\p{S}]+/u)
    .filter(Boolean);
  if (!terms.length) {
    return null;
  }
  return terms
    .map((term, index) => `"${term.replace(/"/g, '""')}"${index === terms.length - 1 ? '*' : ''}`)
    .join(' ');
}

const json = value => JSON.stringify(value === undefined ? null : value);

/**
 * The documents a match finds. CROSS JOIN keeps the full text match the outermost loop: SQLite
 * does not reorder a CROSS JOIN, and with another order it runs the match once per row of the
 * inner table (a filter count over 1,200 filter rows took 6 s instead of a few milliseconds).
 */
const MATCHED_DOCS = 'FROM search_fts CROSS JOIN search_docs d ON d.rowid = search_fts.rowid';

export class SqliteSearchEngine extends SearchEngine {
  /**
   * @param {Object} options
   * @param {import('node:sqlite').DatabaseSync} options.db - the content database
   */
  constructor({ db }) {
    super();
    this.db = db;
    db.exec(SCHEMA);
  }

  features() {
    return { stemming: false, extraction: false, facets: true, highlighting: true };
  }

  async health() {
    return { ok: true };
  }

  async upsert(documents) {
    const find = this.db.prepare('SELECT rowid FROM search_docs WHERE key = ?');
    const insert = this.db.prepare(`
      INSERT INTO search_docs (key, kind, id, type, locale, address, section, title, summary, date, image, fields, referrers)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, id = excluded.id, type = excluded.type,
        locale = excluded.locale, address = excluded.address, section = excluded.section, title = excluded.title,
        summary = excluded.summary, date = excluded.date, image = excluded.image, fields = excluded.fields,
        referrers = excluded.referrers
    `);
    const removeText = this.db.prepare('DELETE FROM search_fts WHERE rowid = ?');
    const insertText = this.db.prepare('INSERT INTO search_fts (rowid, title, summary, text) VALUES (?, ?, ?, ?)');
    const removeFilters = this.db.prepare('DELETE FROM search_filters WHERE doc_rowid = ?');
    const insertFilter = this.db.prepare('INSERT INTO search_filters (doc_rowid, name, value) VALUES (?, ?, ?)');
    this.transaction(() => {
      for (const document of documents) {
        insert.run(
          document.key, document.kind, document.id, document.type, document.locale ?? null, document.address ?? null,
          document.section ?? null, document.title || '', document.summary ?? null, document.date ?? null,
          document.image ?? null, json(document.fields || {}), document.referrers ? json(document.referrers) : null
        );
        const { rowid } = find.get(document.key);
        removeText.run(rowid);
        insertText.run(rowid, document.title || '', document.summary || '', document.text || '');
        removeFilters.run(rowid);
        for (const [name, values] of Object.entries(document.filters || {})) {
          for (const value of values) {
            insertFilter.run(rowid, name, value);
          }
        }
      }
    });
  }

  async remove(keys) {
    const find = this.db.prepare('SELECT rowid FROM search_docs WHERE key = ?');
    this.transaction(() => {
      for (const key of keys) {
        const row = find.get(key);
        if (row) {
          this.removeRow(row.rowid);
        }
      }
    });
  }

  async removeAllExcept(keys) {
    this.transaction(() => {
      this.db.exec('CREATE TEMP TABLE IF NOT EXISTS search_keep (key TEXT PRIMARY KEY); DELETE FROM search_keep;');
      const keep = this.db.prepare('INSERT OR IGNORE INTO search_keep (key) VALUES (?)');
      for (const key of keys) {
        keep.run(key);
      }
      const stale = this.db.prepare('SELECT rowid FROM search_docs WHERE key NOT IN (SELECT key FROM search_keep)').all();
      stale.forEach(row => this.removeRow(row.rowid));
      this.db.exec('DELETE FROM search_keep;');
    });
  }

  removeRow(rowid) {
    this.db.prepare('DELETE FROM search_fts WHERE rowid = ?').run(rowid);
    this.db.prepare('DELETE FROM search_filters WHERE doc_rowid = ?').run(rowid);
    this.db.prepare('DELETE FROM search_docs WHERE rowid = ?').run(rowid);
  }

  transaction(work) {
    this.db.exec('BEGIN');
    try {
      work();
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /**
   * The conditions of a query except the text, as SQL on search_docs d, with their parameters.
   * @param {Object} request
   * @param {string} [leaveOut] - a filter left out, for its counts
   */
  conditions(request, leaveOut) {
    const where = [];
    const parameters = [];
    if (request.locale) {
      where.push('(d.locale = ? OR d.locale IS NULL)');
      parameters.push(request.locale);
    }
    if (request.types && request.types.length && leaveOut !== 'type') {
      where.push(`d.type IN (${request.types.map(() => '?').join(', ')})`);
      parameters.push(...request.types);
    }
    if (request.section) {
      where.push('d.section = ?');
      parameters.push(request.section);
    }
    for (const [name, value] of Object.entries(request.filters || {})) {
      if (name === leaveOut) {
        continue;
      }
      where.push('EXISTS (SELECT 1 FROM search_filters f WHERE f.doc_rowid = d.rowid AND f.name = ? AND f.value = ?)');
      parameters.push(name, value);
    }
    return { where, parameters };
  }

  async query(request) {
    const match = matchExpression(request.text);
    const empty = { total: 0, hits: [], counts: {} };
    if (match === null) {
      return empty;
    }
    const { where, parameters } = this.conditions(request);
    const filter = ['search_fts MATCH ?', ...where].join(' AND ');
    const from = MATCHED_DOCS;
    const { total } = this.db.prepare(`SELECT count(*) AS total ${from} WHERE ${filter}`).get(match, ...parameters);
    const offset = (request.page - 1) * request.size;
    const rows = this.db.prepare(`
      SELECT d.kind, d.id, d.type, d.address, d.title, d.summary, d.date, d.image, d.fields, d.referrers,
        snippet(search_fts, -1, ?, ?, '…', 24) AS snippet
      ${from} WHERE ${filter}
      ORDER BY bm25(search_fts, ${WEIGHTS.join(', ')}), d.key
      LIMIT ? OFFSET ?
    `).all(MARK_START, MARK_END, match, ...parameters, request.size, offset);
    return {
      total,
      hits: rows.map(row => {
        const hit = {
          kind: row.kind,
          id: row.id,
          type: row.type,
          address: row.address,
          title: row.title,
          snippet: snippetHtml(row.snippet),
          fields: JSON.parse(row.fields)
        };
        for (const field of ['summary', 'date', 'image']) {
          if (row[field] !== null) {
            hit[field] = row[field];
          }
        }
        if (row.referrers !== null) {
          hit.referrers = JSON.parse(row.referrers);
        }
        return hit;
      }),
      counts: this.counts(request, match)
    };
  }

  /** Hits per value of the type and of each named filter, each counted without its own filter. */
  counts(request, match) {
    const counts = {};
    const from = MATCHED_DOCS;
    {
      const { where, parameters } = this.conditions(request, 'type');
      const rows = this.db.prepare(`SELECT d.type AS value, count(*) AS n ${from} WHERE ${['search_fts MATCH ?', ...where].join(' AND ')} GROUP BY d.type ORDER BY n DESC, value`)
        .all(match, ...parameters);
      counts.type = Object.fromEntries(rows.map(row => [row.value, row.n]));
    }
    for (const name of request.filterNames || []) {
      const { where, parameters } = this.conditions(request, name);
      const rows = this.db.prepare(`
        SELECT f.value AS value, count(DISTINCT d.rowid) AS n ${from}
        CROSS JOIN search_filters f ON f.doc_rowid = d.rowid AND f.name = ?
        WHERE ${['search_fts MATCH ?', ...where].join(' AND ')}
        GROUP BY f.value ORDER BY n DESC, value
      `).all(name, match, ...parameters);
      counts[name] = Object.fromEntries(rows.map(row => [row.value, row.n]));
    }
    return counts;
  }
}

export default SqliteSearchEngine;
