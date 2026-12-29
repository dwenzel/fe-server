/**
 * Content repository on SQLite, using the built-in node:sqlite module (Node 22.13 or later).
 *
 * Documents are stored as JSON. Pages and items have columns for what is looked up directly
 * (parent and slug, type, holder); slot entries are stored per holder, with a table of references
 * so that removing an independent item finds every slot that refers to it.
 *
 * Every write runs in one transaction. A file database uses write-ahead logging, so that readers
 * see the state before or after a write and are not blocked by it.
 *
 * Selections are translated into SQL. Filters, ordering, limit and offset follow the rules of
 * applySelection in selections.js; the shared repository tests check that both give the same result.
 * A property that every picked type declares as a plain value (string, number or boolean) is
 * compared directly, and an index on type and that property is created when a selection first uses
 * it. Any other property may hold lists and values of mixed kinds; it is evaluated per candidate.
 * A selection of pages below a page gets the ids of that subtree once and passes them as a list to
 * the count and to each type's query; a small subtree is where the count starts.
 *
 * Derived data, kept current by triggers in the database, so that any writer keeps it correct:
 * - page_locales: per page its parent, its own locale and its effective locale, the own locale or
 *   that of its nearest ancestor that has one (NULL if none, also on a cycle of parents). Small rows
 *   without the document, so that keeping them costs little on writes: a written page gets its row
 *   by walking up page_locales, and the row changes only when the parent or the own locale changes;
 *   when an effective locale changes, or a page is removed, the pages below that inherit it follow.
 *   Selections by locale check this table. Added and filled on open when missing; the column that
 *   an earlier version kept on the page row is removed.
 * - selection_values: for each property in selection_properties, one row per plain value of a page
 *   or independent item (per element of a list; none for objects). A property is listed, and its
 *   values filled, when a selection first filters on it without a plain kind; filters then read
 *   this table instead of each candidate's JSON.
 */
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ContentRepository } from './content-repository.js';
import { fileDigestsOfJson } from '../files/file-references.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pages (
    id TEXT PRIMARY KEY,
    parent TEXT,
    slug TEXT,
    is_root INTEGER NOT NULL DEFAULT 0,
    type TEXT NOT NULL,
    doc TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS pages_parent_slug ON pages (parent, slug);
  CREATE INDEX IF NOT EXISTS pages_type ON pages (type);
  CREATE INDEX IF NOT EXISTS pages_root ON pages (is_root) WHERE is_root = 1;

  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    holder_kind TEXT,
    holder_id TEXT,
    doc TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS items_independent_type ON items (type) WHERE holder_kind IS NULL;
  CREATE INDEX IF NOT EXISTS items_holder ON items (holder_kind, holder_id);

  CREATE TABLE IF NOT EXISTS slots (
    holder_kind TEXT NOT NULL,
    holder_id TEXT NOT NULL,
    entries TEXT NOT NULL,
    PRIMARY KEY (holder_kind, holder_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS refs (
    holder_kind TEXT NOT NULL,
    holder_id TEXT NOT NULL,
    ref TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS refs_ref ON refs (ref);
  CREATE INDEX IF NOT EXISTS refs_holder ON refs (holder_kind, holder_id);

  CREATE TABLE IF NOT EXISTS shared (
    name TEXT NOT NULL,
    locale TEXT NOT NULL DEFAULT '',
    doc TEXT NOT NULL,
    PRIMARY KEY (name, locale)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS publications (
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    published_at TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    PRIMARY KEY (kind, id)
  ) STRICT;
`;

/**
 * The rows of page_locales below a page (NEW or OLD in a trigger) that have no locale of their own;
 * ends on cycles.
 */
const inheritingBelow = page => `
  WITH RECURSIVE below(id) AS (
    SELECT id FROM page_locales WHERE parent = ${page}.id AND locale IS NULL
    UNION SELECT l.id FROM page_locales l JOIN below ON l.parent = below.id WHERE l.locale IS NULL
  ) SELECT id FROM below`;

/**
 * The effective locale of a written page (NEW in a trigger on pages): its own locale, or that of its
 * nearest ancestor that has one; NULL if there is none, also on a cycle of parents. Walks up
 * page_locales from the new values, never through the page's own previous row, and ends on cycles.
 */
const effectiveLocaleOf = page => `(
  WITH RECURSIVE up(id, parent, locale) AS (
    SELECT ${page}.id, ${page}.parent, ${page}.locale
    UNION SELECT l.id, l.parent, l.locale FROM page_locales l JOIN up ON l.id = up.parent
    WHERE up.locale IS NULL AND l.id <> ${page}.id
  ) SELECT locale FROM up WHERE locale IS NOT NULL)`;

/**
 * The effective locale of pages in a table of its own, small rows without the document, kept current
 * by triggers for any writer of the database. A written page gets its row; the row changes only when
 * the parent or the page's own locale changes. When an effective locale changes, the pages below
 * that inherit it follow; when a page is removed, the pages below that inherited from it have none.
 * Descendants are updated in one statement, so the result is the same with recursive triggers on or off.
 */
const PAGE_LOCALES_TABLE = `
  CREATE TABLE page_locales (
    id TEXT PRIMARY KEY,
    parent TEXT,
    locale TEXT,
    effective_locale TEXT
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX page_locales_parent ON page_locales (parent, locale);
  CREATE INDEX page_locales_effective ON page_locales (effective_locale);
`;

const PAGE_LOCALES_TRIGGERS = `
  CREATE TRIGGER IF NOT EXISTS page_locales_insert_v2 AFTER INSERT ON pages BEGIN
    INSERT OR REPLACE INTO page_locales (id, parent, locale, effective_locale)
    VALUES (NEW.id, NEW.parent, NEW.locale, ${effectiveLocaleOf('NEW')});
  END;
  CREATE TRIGGER IF NOT EXISTS page_locales_update_v2 AFTER UPDATE OF id, doc, parent ON pages
  WHEN OLD.id IS NOT NEW.id OR OLD.parent IS NOT NEW.parent OR OLD.locale IS NOT NEW.locale BEGIN
    DELETE FROM page_locales WHERE id = OLD.id AND OLD.id IS NOT NEW.id;
    INSERT OR REPLACE INTO page_locales (id, parent, locale, effective_locale)
    SELECT NEW.id, NEW.parent, NEW.locale, ${effectiveLocaleOf('NEW')} WHERE OLD.id IS NOT NEW.id;
    UPDATE page_locales SET parent = NEW.parent, locale = NEW.locale, effective_locale = ${effectiveLocaleOf('NEW')}
    WHERE id = NEW.id AND OLD.id IS NEW.id;
  END;
  CREATE TRIGGER IF NOT EXISTS page_locales_delete_v2 AFTER DELETE ON pages BEGIN
    DELETE FROM page_locales WHERE id = OLD.id;
  END;
  CREATE TRIGGER IF NOT EXISTS page_locales_inherit_v2 AFTER UPDATE OF effective_locale ON page_locales
  WHEN OLD.effective_locale IS NOT NEW.effective_locale BEGIN
    UPDATE page_locales SET effective_locale = NEW.effective_locale
    WHERE id IN (${inheritingBelow('NEW')}) AND effective_locale IS NOT NEW.effective_locale;
  END;
  CREATE TRIGGER IF NOT EXISTS page_locales_adopt_v2 AFTER INSERT ON page_locales
  WHEN EXISTS (SELECT 1 FROM page_locales WHERE parent = NEW.id) BEGIN
    UPDATE page_locales SET effective_locale = NEW.effective_locale
    WHERE id IN (${inheritingBelow('NEW')}) AND effective_locale IS NOT NEW.effective_locale;
  END;
  CREATE TRIGGER IF NOT EXISTS page_locales_orphan_v2 AFTER DELETE ON page_locales BEGIN
    UPDATE page_locales SET effective_locale = NULL WHERE id IN (${inheritingBelow('OLD')}) AND effective_locale IS NOT NULL;
  END;
`;

/** Fills page_locales from all pages: own locales, then the effective locale walking down. Before the triggers exist. */
const FILL_PAGE_LOCALES = `
  INSERT INTO page_locales (id, parent, locale) SELECT id, parent, locale FROM pages;
  WITH RECURSIVE inherited(id, locale) AS (
    SELECT id, locale FROM page_locales WHERE locale IS NOT NULL
    UNION SELECT l.id, inherited.locale FROM page_locales l JOIN inherited ON l.parent = inherited.id WHERE l.locale IS NULL
  ) UPDATE page_locales SET effective_locale = inherited.locale FROM inherited WHERE inherited.id = page_locales.id;
`;

/** What version 1 kept on the page row; removed on open. */
const DROP_EFFECTIVE_LOCALE_V1 = `
  DROP TRIGGER IF EXISTS pages_effective_locale_insert_v1;
  DROP TRIGGER IF EXISTS pages_effective_locale_update_v1;
  DROP TRIGGER IF EXISTS pages_effective_locale_inherit_v1;
  DROP TRIGGER IF EXISTS pages_effective_locale_delete_v1;
  DROP INDEX IF EXISTS pages_effective_locale;
`;

/**
 * The ids of the pages below a page, as a JSON array, and their number. Walks down page_locales,
 * whose index on parent holds the ids, ends on cycles, and leaves out the page itself, which a cycle
 * can lead back to: a page is never below itself.
 */
const SUBTREE = `
  WITH RECURSIVE below(id) AS (
    SELECT id FROM page_locales WHERE parent = ?
    UNION SELECT l.id FROM page_locales l JOIN below ON l.parent = below.id
  ) SELECT json_group_array(id) AS ids, count(*) AS size FROM below WHERE id <> ?`;


/** The most subtrees kept between writes. */
const MAX_KEPT_SUBTREES = 100;

const KIND_OF_TABLE = { pages: 'page', items: 'item' };

/** The values of a property in a document (NEW in a trigger, or a table row) as rows of selection_values. */
const valueRows = (kind, document) => `
  SELECT '${kind}', r.property, je.type, je.atom, ${document}.id
  FROM selection_properties r, json_each(${document}.doc, r.path) je
  WHERE r.kind = '${kind}' AND json_type(${document}.doc, r.path) <> 'object' AND je.atom IS NOT NULL`;

/**
 * The values of data properties that selections filter on without a plain kind, one row per value
 * (per element of a list), for pages and independent items. The properties are listed in
 * selection_properties when a selection first uses them; triggers keep the values current.
 */
const VALUES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS selection_properties (
    kind TEXT NOT NULL,
    property TEXT NOT NULL,
    path TEXT NOT NULL,
    PRIMARY KEY (kind, property)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS selection_values (
    kind TEXT NOT NULL,
    property TEXT NOT NULL,
    type TEXT NOT NULL,
    value ANY NOT NULL,
    id TEXT NOT NULL,
    PRIMARY KEY (kind, property, value, type, id)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS selection_values_id ON selection_values (kind, id);

  CREATE TRIGGER IF NOT EXISTS pages_selection_values_insert_v1 AFTER INSERT ON pages BEGIN
    INSERT OR IGNORE INTO selection_values (kind, property, type, value, id) ${valueRows('page', 'NEW')};
  END;
  CREATE TRIGGER IF NOT EXISTS pages_selection_values_update_v1 AFTER UPDATE OF id, doc ON pages BEGIN
    DELETE FROM selection_values WHERE kind = 'page' AND id = OLD.id;
    INSERT OR IGNORE INTO selection_values (kind, property, type, value, id) ${valueRows('page', 'NEW')};
  END;
  CREATE TRIGGER IF NOT EXISTS pages_selection_values_delete_v1 AFTER DELETE ON pages BEGIN
    DELETE FROM selection_values WHERE kind = 'page' AND id = OLD.id;
  END;

  CREATE TRIGGER IF NOT EXISTS items_selection_values_insert_v1 AFTER INSERT ON items WHEN NEW.holder_kind IS NULL BEGIN
    INSERT OR IGNORE INTO selection_values (kind, property, type, value, id) ${valueRows('item', 'NEW')};
  END;
  CREATE TRIGGER IF NOT EXISTS items_selection_values_update_v1 AFTER UPDATE OF id, doc, holder_kind ON items BEGIN
    DELETE FROM selection_values WHERE kind = 'item' AND id = OLD.id;
    INSERT OR IGNORE INTO selection_values (kind, property, type, value, id)
      SELECT * FROM (${valueRows('item', 'NEW')}) WHERE NEW.holder_kind IS NULL;
  END;
  CREATE TRIGGER IF NOT EXISTS items_selection_values_delete_v1 AFTER DELETE ON items BEGIN
    DELETE FROM selection_values WHERE kind = 'item' AND id = OLD.id;
  END;
`;

/** JSON path of a data property, e.g. date -> $.data."date", link.href -> $.data."link"."href" */
export function dataPath(property) {
  return `$.data.${property.split('.').map(key => `"${key.replace(/["\\]/g, '\\$&')}"`).join('.')}`;
}

const NUMERIC = "('integer', 'real')";
const BOOLEAN = "('true', 'false')";

/**
 * Managed files (see services/files/file-store.js): a row per stored file, and the index of which
 * document refers to which file. The references of a document are found by the SQL function
 * file_digests, which this repository registers (see services/files/file-references.js for the
 * rule). Triggers keep file_refs current on every write through this repository: a written page,
 * item or shared document gets its references anew, a removed one loses them. When a reference
 * goes, the file's released_at is set, from which its retention is counted.
 */
const fileReferencesOf = (doc, kind, key) => `
  DELETE FROM file_refs WHERE kind = '${kind}' AND doc_key = ${key};
  INSERT INTO file_refs (kind, doc_key, digest)
    SELECT '${kind}', ${key}, value FROM json_each(file_digests(${doc}));`;

const FILE_TRIGGER_NAMES = ['pages', 'items', 'shared'].flatMap(table => ['insert', 'update', 'delete'].map(event => `${table}_file_refs_${event}`));

const fileTriggers = (table, kind, key) => `
  CREATE TRIGGER ${table}_file_refs_insert AFTER INSERT ON ${table} BEGIN
    ${fileReferencesOf('NEW.doc', kind, key('NEW'))}
  END;
  CREATE TRIGGER ${table}_file_refs_update AFTER UPDATE OF doc ON ${table} BEGIN
    ${fileReferencesOf('NEW.doc', kind, key('NEW'))}
  END;
  CREATE TRIGGER ${table}_file_refs_delete AFTER DELETE ON ${table} BEGIN
    DELETE FROM file_refs WHERE kind = '${kind}' AND doc_key = ${key('OLD')};
  END;`;

const FILES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS files (
    digest TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    size INTEGER NOT NULL,
    uploaded_at INTEGER NOT NULL,
    released_at INTEGER
  ) STRICT;

  CREATE TABLE IF NOT EXISTS file_refs (
    kind TEXT NOT NULL,
    doc_key TEXT NOT NULL,
    digest TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS file_refs_digest ON file_refs (digest);
  CREATE INDEX IF NOT EXISTS file_refs_doc ON file_refs (kind, doc_key);

  CREATE TRIGGER IF NOT EXISTS file_refs_released AFTER DELETE ON file_refs BEGIN
    UPDATE files SET released_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE digest = OLD.digest;
  END;
`;

/** The triggers, created anew on every open, so that a database follows the current rule. */
const FILE_TRIGGERS = `
  ${FILE_TRIGGER_NAMES.map(name => `DROP TRIGGER IF EXISTS ${name};`).join('\n  ')}
  ${fileTriggers('pages', 'page', row => `${row}.id`)}
  ${fileTriggers('items', 'item', row => `${row}.id`)}
  ${fileTriggers('shared', 'shared', row => `${row}.name || '|' || ${row}.locale`)}
`;

/** References of documents stored before the index existed. */
const FILL_FILE_REFS = `
  INSERT INTO file_refs (kind, doc_key, digest)
    SELECT 'page', p.id, d.value FROM pages p, json_each(file_digests(p.doc)) d;
  INSERT INTO file_refs (kind, doc_key, digest)
    SELECT 'item', i.id, d.value FROM items i, json_each(file_digests(i.doc)) d;
  INSERT INTO file_refs (kind, doc_key, digest)
    SELECT 'shared', s.name || '|' || s.locale, d.value FROM shared s, json_each(file_digests(s.doc)) d;
`;

export class SqliteRepository extends ContentRepository {
  /**
   * @param {Object} [options]
   * @param {string} [options.location] - path of the database file, or ':memory:' (default)
   */
  constructor({ location = ':memory:' } = {}) {
    super();
    this.location = location;
    // The subtrees of page selections by page, kept until the next write (see subtreeOf)
    this.subtrees = new Map();
    this.db = new DatabaseSync(location);
    this.db.exec('PRAGMA foreign_keys = ON');
    if (location !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL');
      this.db.exec('PRAGMA synchronous = NORMAL');
    }
    this.db.exec(SCHEMA);
    this.addLocaleColumns();
    this.db.exec(VALUES_SCHEMA);
    this.addFileTables();
    this.statements = new Map();
    this.indexes = new Set();
    this.valueProperties = new Set();
  }

  /** The tables of managed files; on first open, the references of documents already stored. */
  addFileTables() {
    this.db.function('file_digests', { deterministic: true }, fileDigestsOfJson);
    const hadIndex = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'file_refs'").get() !== undefined;
    this.transaction(() => {
      this.db.exec(FILES_SCHEMA);
      this.db.exec(FILE_TRIGGERS);
      if (!hadIndex) {
        this.db.exec(FILL_FILE_REFS);
      }
    });
  }

  /**
   * The locale of a page as a virtual generated column, and the effective locale of pages in
   * page_locales, kept current by triggers. Added on open when missing and then filled once; what an
   * earlier version kept on the page row for this is removed, also after a rollback to it.
   */
  addLocaleColumns() {
    let columns = this.db.prepare('PRAGMA table_xinfo(pages)').all().map(column => column.name);
    if (!columns.includes('locale')) {
      this.db.exec("ALTER TABLE pages ADD COLUMN locale TEXT GENERATED ALWAYS AS (json_extract(doc, '$.locale')) VIRTUAL");
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS pages_locale ON pages (locale) WHERE locale IS NOT NULL');
    const hasTable = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'page_locales'").get() !== undefined;
    columns = this.db.prepare('PRAGMA table_xinfo(pages)').all().map(column => column.name);
    if (!hasTable || columns.includes('effective_locale')) {
      this.transaction(() => {
        this.db.exec(DROP_EFFECTIVE_LOCALE_V1);
        if (columns.includes('effective_locale')) {
          this.db.exec('ALTER TABLE pages DROP COLUMN effective_locale');
        }
        if (!hasTable) {
          this.db.exec(PAGE_LOCALES_TABLE);
          this.db.exec(FILL_PAGE_LOCALES);
        }
      });
    }
    this.db.exec(PAGE_LOCALES_TRIGGERS);
  }

  /** A prepared statement, prepared once. */
  statement(sql) {
    if (!this.statements.has(sql)) {
      this.statements.set(sql, this.db.prepare(sql));
    }
    return this.statements.get(sql);
  }

  /** Runs a function in one transaction; rolls back if it throws. */
  transaction(work) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    } finally {
      // Every change of the page tree is written in a transaction
      this.subtrees.clear();
    }
  }

  /** Closes the database; closing it again does nothing. */
  close() {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.statements.clear();
    this.db.close();
  }

  /* Pages ------------------------------------------------------------------------------------- */

  async getPage(id) {
    const row = this.statement('SELECT doc FROM pages WHERE id = ?').get(id);
    return row ? JSON.parse(row.doc) : null;
  }

  async hasPage(id) {
    return this.statement('SELECT 1 FROM pages WHERE id = ?').get(id) !== undefined;
  }

  async listPages() {
    return this.statement('SELECT doc FROM pages ORDER BY rowid').all().map(row => JSON.parse(row.doc));
  }

  async rootPage() {
    const row = this.statement('SELECT doc FROM pages WHERE is_root = 1 ORDER BY rowid LIMIT 1').get();
    return row ? JSON.parse(row.doc) : null;
  }

  async childrenOf(id) {
    return this.statement('SELECT doc FROM pages WHERE parent = ? ORDER BY rowid').all(id).map(row => JSON.parse(row.doc));
  }

  async resolvePath(segments) {
    const { page, complete } = await this.resolveNearest(segments);
    return complete ? page : null;
  }

  async resolveNearest(segments) {
    let row = this.statement('SELECT id, doc FROM pages WHERE is_root = 1 ORDER BY rowid LIMIT 1').get();
    if (!row) {
      return { page: null, complete: false, matched: 0 };
    }
    for (const [matched, segment] of segments.entries()) {
      const next = this.statement('SELECT id, doc FROM pages WHERE parent = ? AND slug = ? ORDER BY rowid LIMIT 1').get(row.id, segment);
      if (!next) {
        return { page: JSON.parse(row.doc), complete: false, matched };
      }
      row = next;
    }
    return { page: JSON.parse(row.doc), complete: true, matched: segments.length };
  }

  async replacePage(page, slotsPlan, publication = null) {
    const document = { ...page };
    delete document.slots;
    this.transaction(() => {
      if (slotsPlan) {
        this.applySlots('page', page.id, slotsPlan);
      }
      this.statement(`
        INSERT INTO pages (id, parent, slug, is_root, type, doc) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET parent = excluded.parent, slug = excluded.slug, is_root = excluded.is_root,
          type = excluded.type, doc = excluded.doc
      `).run(
        page.id,
        page.parent ?? null,
        page.slug ?? null,
        page.isRoot === true ? 1 : 0,
        page.type === undefined ? 'default' : page.type,
        JSON.stringify(document)
      );
      this.recordPublication('page', page.id, publication);
    });
  }

  async removePage(id) {
    return this.transaction(() => {
      if (!this.statement('SELECT 1 FROM pages WHERE id = ?').get(id)) {
        return false;
      }
      this.removeEmbedded('page', id);
      this.statement('DELETE FROM pages WHERE id = ?').run(id);
      this.recordPublication('page', id, null);
      return true;
    });
  }

  /* Items ------------------------------------------------------------------------------------- */

  async getItem(id) {
    const row = this.statement('SELECT doc FROM items WHERE id = ?').get(id);
    return row ? JSON.parse(row.doc) : null;
  }

  async holderOf(id) {
    const row = this.statement('SELECT holder_kind, holder_id FROM items WHERE id = ?').get(id);
    return row && row.holder_kind ? { kind: row.holder_kind, id: row.holder_id } : null;
  }

  async slotsOf(kind, id) {
    const row = this.statement('SELECT entries FROM slots WHERE holder_kind = ? AND holder_id = ?').get(kind, id);
    return row ? JSON.parse(row.entries) : {};
  }

  async listItems({ independentOnly = false } = {}) {
    const sql = independentOnly
      ? 'SELECT doc FROM items WHERE holder_kind IS NULL ORDER BY rowid'
      : 'SELECT doc FROM items ORDER BY rowid';
    return this.statement(sql).all().map(row => JSON.parse(row.doc));
  }

  async replaceIndependentItem(plan, publication = null) {
    const { item, slots, embedded } = plan;
    this.transaction(() => {
      this.statement(`
        INSERT INTO items (id, type, holder_kind, holder_id, doc) VALUES (?, ?, NULL, NULL, ?)
        ON CONFLICT (id) DO UPDATE SET type = excluded.type, holder_kind = NULL, holder_id = NULL, doc = excluded.doc
      `).run(item.id, item.type, JSON.stringify(item));
      this.applySlots('item', item.id, { slots, embedded });
      this.recordPublication('item', item.id, publication);
    });
  }

  async removeIndependentItem(id) {
    return this.transaction(() => {
      const row = this.statement('SELECT holder_kind, holder_id FROM items WHERE id = ?').get(id);
      if (!row) {
        return { removed: false };
      }
      if (row.holder_kind) {
        return { removed: false, conflict: { holder: { kind: row.holder_kind, id: row.holder_id } } };
      }
      this.removeEmbedded('item', id);
      this.statement('DELETE FROM items WHERE id = ?').run(id);
      this.recordPublication('item', id, null);
      const holders = this.statement('SELECT DISTINCT holder_kind, holder_id FROM refs WHERE ref = ?').all(id);
      for (const holder of holders) {
        const slots = JSON.parse(this.statement('SELECT entries FROM slots WHERE holder_kind = ? AND holder_id = ?')
          .get(holder.holder_kind, holder.holder_id).entries);
        for (const name of Object.keys(slots)) {
          slots[name] = slots[name].filter(entry => entry.ref !== id);
        }
        this.statement('UPDATE slots SET entries = ? WHERE holder_kind = ? AND holder_id = ?')
          .run(JSON.stringify(slots), holder.holder_kind, holder.holder_id);
      }
      this.statement('DELETE FROM refs WHERE ref = ?').run(id);
      return { removed: true };
    });
  }

  /* Selections -------------------------------------------------------------------------------- */

  async selectItems(selection, types, plainKinds = {}) {
    return this.select('items', selection, types, ['holder_kind IS NULL'], [], plainKinds);
  }

  async selectPages(selection, types, plainKinds = {}, { exclude, locale } = {}) {
    const where = [];
    const params = [];
    if (exclude !== undefined) {
      where.push('id <> ?');
      params.push(exclude);
    }
    if (locale !== undefined) {
      where.push('EXISTS (SELECT 1 FROM page_locales l WHERE l.id = pages.id AND l.effective_locale = ?)');
      params.push(locale);
    }
    let countFrom = null;
    if (selection.below !== undefined) {
      // The subtree once, for the count and every type's query. The count starts from the smaller of
      // the two: the subtree, or the pages of the types, which the index on type gives cheaply
      const { ids, size } = this.subtreeOf(selection.below);
      where.push('id IN (SELECT value FROM json_each(?))');
      params.push(ids);
      if (size < this.pagesOfTypes(types)) {
        countFrom = { sql: '(SELECT value AS below_id FROM json_each(?)) AS below CROSS JOIN pages ON pages.id = below.below_id', params: [ids] };
      }
    }
    return this.select('pages', selection, types, where, params, plainKinds, countFrom);
  }

  /**
   * The pages below a page as a JSON array of ids, and their number. Kept per page until the next
   * write, since a rendered page often selects several times below the same page.
   */
  subtreeOf(id) {
    if (!this.subtrees.has(id)) {
      if (this.subtrees.size >= MAX_KEPT_SUBTREES) {
        this.subtrees.clear();
      }
      this.subtrees.set(id, this.statement(SUBTREE).get(id, id));
    }
    return this.subtrees.get(id);
  }

  /** The number of pages of the given types, through the index on type. */
  pagesOfTypes(types) {
    if (types.length === 0) {
      return 0;
    }
    return this.statement(`SELECT count(*) AS n FROM pages WHERE type IN (${types.map(() => '?').join(', ')})`).get(...types).n;
  }

  /**
   * Counts and picks the rows of a table of the given types that satisfy a selection and the given
   * conditions.
   *
   * With a limit and an ordering by plain properties only, the rows are picked per type, each through
   * the index of the ordering and limited to limit plus offset, and merged in SQL, so that values
   * compare as before. Otherwise they are picked in one query.
   *
   * countFrom, if given, is the FROM clause of the count ({ sql, params }), so that counting can start
   * from a smaller set of rows than the table; its conditions still come from where.
   */
  select(table, selection, types, where, params, plainKinds, countFrom = null) {
    const plain = property => Object.hasOwn(plainKinds, property) ? plainKinds[property] : null;
    for (const { property } of selection.filter || []) {
      if (plain(property)) {
        this.ensureIndex(table, property);
      }
    }
    // The conditions of the rows differ from those of the count only in how a value table is consulted
    const conditions = [];
    const rowConditions = [];
    const filterParams = [];
    for (const filter of selection.filter || []) {
      let condition;
      if (plain(filter.property)) {
        condition = plainFilterCondition(filter, plain(filter.property));
      } else if (this.ensureValues(table, filter.property)) {
        condition = valuesFilterCondition(table, filter);
      } else {
        condition = filterCondition(filter);
      }
      conditions.push(condition.sql);
      rowConditions.push(condition.rowSql ?? condition.sql);
      filterParams.push(...condition.params);
    }
    // Listed ids restrict the rows like a condition of the caller
    const listed = selection.ids === undefined ? null : JSON.stringify(selection.ids);
    const listedWhere = listed === null ? where : [...where, 'id IN (SELECT value FROM json_each(?))'];
    const listedParams = listed === null ? params : [...params, listed];
    const typesSql = `type IN (${types.map(() => '?').join(', ') || 'NULL'})`;
    const whereSql = [...listedWhere, typesSql, ...conditions].join(' AND ');
    const total = this.db.prepare(`SELECT count(*) AS total FROM ${countFrom ? countFrom.sql : table} WHERE ${whereSql}`)
      .get(...(countFrom ? countFrom.params : []), ...listedParams, ...types, ...filterParams).total;

    const order = selection.order || [];
    const offset = selection.offset || 0;
    const allPlain = order.length > 0 && order.every(entry => plain(entry.property));
    let rows;
    if (selection.limit !== undefined && allPlain && types.length > 0) {
      this.ensureOrderIndex(table, order);
      const keys = order.map((entry, index) => ({ ...entry, column: `k${index}` }));
      const inner = [...order.flatMap(plainOrderTerms), 'id ASC'].join(', ');
      const outer = [...keys.flatMap(key => keyOrderTerms(key)), 'id ASC'].join(', ');
      const columns = ['doc', 'id', ...keys.map(key => `${valueExpression(key.property)} AS ${key.column}`)].join(', ');
      const rowWhere = [...listedWhere, 'type = ?', ...rowConditions].join(' AND ');
      const perType = `SELECT * FROM (SELECT ${columns} FROM ${table} WHERE ${rowWhere} ORDER BY ${inner} LIMIT ?)`;
      const sql = `SELECT doc FROM (${types.map(() => perType).join(' UNION ALL ')}) ORDER BY ${outer} LIMIT ? OFFSET ?`;
      rows = this.db.prepare(sql).all(
        ...types.flatMap(type => [...listedParams, type, ...filterParams, selection.limit + offset]),
        selection.limit,
        offset
      );
    } else {
      // Without a stated ordering, listed entries keep the listed order: their position in the list
      const inListedOrder = listed !== null && order.length === 0;
      const orderSql = inListedOrder
        ? `(SELECT CAST(key AS INTEGER) FROM json_each(?) WHERE value = ${table}.id)`
        : [
          ...order.flatMap(entry => (plain(entry.property) ? plainOrderTerms(entry) : orderTerms(entry))),
          'id ASC'
        ].join(', ');
      const rowWhereSql = [...listedWhere, typesSql, ...rowConditions].join(' AND ');
      rows = this.db.prepare(`SELECT doc FROM ${table} WHERE ${rowWhereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
        .all(...listedParams, ...types, ...filterParams, ...(inListedOrder ? [listed] : []), selection.limit === undefined ? -1 : selection.limit, offset);
    }
    return { total, entries: rows.map(row => JSON.parse(row.doc)) };
  }

  /**
   * Creates the index for an ordering by plain properties: type, the order terms, id. Once; a
   * selection that cannot create it runs without it and tries again next time.
   */
  ensureOrderIndex(table, order) {
    const key = JSON.stringify(order.map(({ property, direction }) => [property, direction === 'desc' ? 'desc' : 'asc']));
    const name = `${table}_order_${createHash('sha1').update(key).digest('hex').slice(0, 12)}`;
    if (this.indexes.has(name)) {
      return;
    }
    const partial = table === 'items' ? ' WHERE holder_kind IS NULL' : '';
    try {
      this.db.exec(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (type, ${order.flatMap(plainOrderTerms).join(', ')}, id)${partial}`);
      this.indexes.add(name);
    } catch {
      // the selection is answered without the index
    }
  }

  /**
   * Creates the index on type and a data property, once. A selection that cannot create it, for
   * instance while another connection writes, runs without it and tries again next time.
   */
  ensureIndex(table, property) {
    const name = `${table}_by_${createHash('sha1').update(property).digest('hex').slice(0, 12)}`;
    if (this.indexes.has(name)) {
      return;
    }
    const partial = table === 'items' ? ' WHERE holder_kind IS NULL' : '';
    try {
      this.db.exec(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (type, ${valueExpression(property)})${partial}`);
      this.indexes.add(name);
    } catch {
      // the selection is answered without the index
    }
  }

  /**
   * Lists a property without a plain kind in selection_properties and fills its values, once. A
   * selection that cannot do so, for instance while another connection writes, is answered without
   * the values and tries again next time.
   * @returns {boolean} whether the values of the property can be used
   */
  ensureValues(table, property) {
    const kind = KIND_OF_TABLE[table];
    const key = `${kind} ${property}`;
    if (this.valueProperties.has(key)) {
      return true;
    }
    try {
      this.transaction(() => {
        if (this.statement('SELECT 1 FROM selection_properties WHERE kind = ? AND property = ?').get(kind, property)) {
          return;
        }
        this.statement('INSERT INTO selection_properties (kind, property, path) VALUES (?, ?, ?)').run(kind, property, dataPath(property));
        const independent = table === 'items' ? 'AND t.holder_kind IS NULL' : '';
        this.statement(`
          INSERT OR IGNORE INTO selection_values (kind, property, type, value, id)
          SELECT ?, ?, je.type, je.atom, t.id FROM ${table} t, json_each(t.doc, ?) je
          WHERE json_type(t.doc, ?) <> 'object' AND je.atom IS NOT NULL ${independent}
        `).run(kind, property, dataPath(property), dataPath(property));
      });
      this.valueProperties.add(key);
      return true;
    } catch {
      return false;
    }
  }

  /* Shared documents: the document without locale is stored with an empty locale -------------- */

  async getShared(name, locale) {
    const row = this.statement('SELECT doc FROM shared WHERE name = ? AND locale = ?').get(name, locale ?? '');
    return row ? JSON.parse(row.doc) : null;
  }

  async putShared(name, locale, document) {
    let created = false;
    this.transaction(() => {
      created = !this.statement('SELECT 1 AS found FROM shared WHERE name = ? AND locale = ?').get(name, locale ?? '');
      this.statement(`
        INSERT INTO shared (name, locale, doc) VALUES (?, ?, ?)
        ON CONFLICT (name, locale) DO UPDATE SET doc = excluded.doc
      `).run(name, locale ?? '', JSON.stringify(document));
    });
    return created;
  }

  async removeShared(name, locale) {
    return this.statement('DELETE FROM shared WHERE name = ? AND locale = ?').run(name, locale ?? '').changes > 0;
  }

  async listShared() {
    return this.statement('SELECT name, locale FROM shared ORDER BY name, locale').all()
      .map(row => (row.locale === '' ? { name: row.name } : { name: row.name, locale: row.locale }));
  }

  /* Publication status ------------------------------------------------------------------------ */

  async listPublications() {
    const status = row => ({ id: row.id, publishedAt: row.published_at, fingerprint: row.fingerprint });
    return {
      pages: this.statement(`
        SELECT p.id, s.published_at, s.fingerprint FROM pages p
        LEFT JOIN publications s ON s.kind = 'page' AND s.id = p.id ORDER BY p.rowid
      `).all().map(status),
      items: this.statement(`
        SELECT i.id, s.published_at, s.fingerprint FROM items i
        LEFT JOIN publications s ON s.kind = 'item' AND s.id = i.id WHERE i.holder_kind IS NULL ORDER BY i.rowid
      `).all().map(status)
    };
  }

  /** Records the publication of a page or independent item, or forgets an earlier one. In a transaction. */
  recordPublication(kind, id, publication) {
    if (publication) {
      this.statement(`
        INSERT INTO publications (kind, id, published_at, fingerprint) VALUES (?, ?, ?, ?)
        ON CONFLICT (kind, id) DO UPDATE SET published_at = excluded.published_at, fingerprint = excluded.fingerprint
      `).run(kind, id, publication.publishedAt, publication.fingerprint);
    } else {
      this.statement('DELETE FROM publications WHERE kind = ? AND id = ?').run(kind, id);
    }
  }

  /* Housekeeping ------------------------------------------------------------------------------ */

  async clear() {
    this.transaction(() => {
      this.db.exec('DELETE FROM refs; DELETE FROM slots; DELETE FROM items; DELETE FROM pages; DELETE FROM shared; DELETE FROM publications;');
    });
  }

  /* Internals: called inside a transaction ---------------------------------------------------- */

  /** Replaces the slots of a holder and its embedded subtree with a plan. */
  applySlots(kind, id, plan) {
    this.removeEmbedded(kind, id);
    this.storeSlots(kind, id, plan.slots);
    const insert = this.statement('INSERT INTO items (id, type, holder_kind, holder_id, doc) VALUES (?, ?, ?, ?, ?)');
    for (const { item, slots, holder } of plan.embedded) {
      insert.run(item.id, item.type, holder.kind, holder.id, JSON.stringify(item));
      this.storeSlots('item', item.id, slots);
    }
  }

  storeSlots(kind, id, slots) {
    if (!Object.keys(slots).length) {
      return;
    }
    this.statement('INSERT INTO slots (holder_kind, holder_id, entries) VALUES (?, ?, ?)').run(kind, id, JSON.stringify(slots));
    const insertRef = this.statement('INSERT INTO refs (holder_kind, holder_id, ref) VALUES (?, ?, ?)');
    for (const entries of Object.values(slots)) {
      for (const entry of entries) {
        if (entry.ref) {
          insertRef.run(kind, id, entry.ref);
        }
      }
    }
  }

  /** Removes the embedded subtree and the slots of a holder. */
  removeEmbedded(kind, id) {
    const embedded = this.statement('SELECT id FROM items WHERE holder_kind = ? AND holder_id = ?').all(kind, id);
    for (const row of embedded) {
      this.removeEmbedded('item', row.id);
    }
    this.statement('DELETE FROM items WHERE holder_kind = ? AND holder_id = ?').run(kind, id);
    this.statement('DELETE FROM slots WHERE holder_kind = ? AND holder_id = ?').run(kind, id);
    this.statement('DELETE FROM refs WHERE holder_kind = ? AND holder_id = ?').run(kind, id);
  }
}

/* Translation of selections ------------------------------------------------------------------- */

/**
 * The condition that one stored value, given by its JSON type and value columns, satisfies a filter.
 * A text value from a query also matches a stored number or boolean, as in applySelection.
 */
function valueCondition(filter, type, value) {
  const params = [];
  const equalTo = (expected) => {
    if (typeof expected === 'number') {
      params.push(expected);
      return `(${type} IN ${NUMERIC} AND ${value} = ?)`;
    }
    if (typeof expected === 'boolean') {
      return `(${type} = '${expected}')`;
    }
    if (typeof expected !== 'string') {
      return '0';
    }
    const alternatives = [`(${type} = 'text' AND ${value} = ?)`];
    params.push(expected);
    if (expected.trim() !== '' && !Number.isNaN(Number(expected))) {
      alternatives.push(`(${type} IN ${NUMERIC} AND ${value} = ?)`);
      params.push(Number(expected));
    }
    if (expected === 'true' || expected === 'false') {
      alternatives.push(`(${type} = '${expected}')`);
    }
    return `(${alternatives.join(' OR ')})`;
  };
  const bound = (expected, operator) => {
    if (typeof expected === 'number') {
      params.push(expected);
      return `(${type} IN ${NUMERIC} AND ${value} ${operator} ?)`;
    }
    if (typeof expected === 'boolean') {
      params.push(expected ? 1 : 0);
      return `(${type} IN ${BOOLEAN} AND ${value} ${operator} ?)`;
    }
    if (typeof expected !== 'string') {
      return '0';
    }
    const alternatives = [`(${type} = 'text' AND ${value} ${operator} ?)`];
    params.push(expected);
    if (expected.trim() !== '' && !Number.isNaN(Number(expected))) {
      alternatives.push(`(${type} IN ${NUMERIC} AND ${value} ${operator} ?)`);
      params.push(Number(expected));
    }
    if (expected === 'true' || expected === 'false') {
      alternatives.push(`(${type} IN ${BOOLEAN} AND ${value} ${operator} ?)`);
      params.push(expected === 'true' ? 1 : 0);
    }
    return `(${alternatives.join(' OR ')})`;
  };

  let sql;
  if (filter.equals !== undefined) {
    sql = equalTo(filter.equals);
  } else if (filter.in !== undefined) {
    sql = filter.in.length ? `(${filter.in.map(equalTo).join(' OR ')})` : '0';
  } else {
    const parts = [];
    if (filter.from !== undefined) {
      parts.push(bound(filter.from, '>='));
    }
    if (filter.to !== undefined) {
      parts.push(bound(filter.to, '<='));
    }
    // A range compares only values of the same kind as its bounds
    sql = parts.length ? `(${parts.join(' AND ')})` : '0';
  }
  return { sql, params };
}

/**
 * A filter holds if the property, or one of its values when it is a list, satisfies it.
 */
function filterCondition(filter) {
  const path = dataPath(filter.property);
  const element = valueCondition(filter, 'je.type', 'je.atom');
  return {
    sql: `(json_type(doc, ?) IS NOT NULL AND json_type(doc, ?) <> 'object' AND EXISTS (SELECT 1 FROM json_each(doc, ?) AS je WHERE ${element.sql}))`,
    params: [path, path, path, ...element.params]
  };
}

/**
 * A filter on a property listed in selection_values: as a set of ids for the count, and as a check per
 * row for the limited rows, which reads only the rows scanned. Both take the same parameters.
 */
function valuesFilterCondition(table, filter) {
  const element = valueCondition(filter, 'v.type', 'v.value');
  // For a value or a set, the stored values that can match, so that they are looked up by key
  const expected = filter.equals !== undefined ? [filter.equals] : filter.in;
  const candidates = expected === undefined ? [] : [...new Set(expected.flatMap(storedCandidates))];
  const lookup = expected === undefined ? '' : `v.value IN (${candidates.map(() => '?').join(', ') || 'NULL'}) AND `;
  const match = `v.kind = ? AND v.property = ? AND ${lookup}${element.sql}`;
  return {
    sql: `id IN (SELECT v.id FROM selection_values v WHERE ${match})`,
    rowSql: `EXISTS (SELECT 1 FROM selection_values v WHERE v.id = ${table}.id AND ${match})`,
    params: [KIND_OF_TABLE[table], filter.property, ...candidates, ...element.params]
  };
}

/**
 * The stored values (as json_each gives them: booleans as 1 and 0) that a value from a query can
 * equal, as in valueCondition: text also as a number or a boolean.
 */
function storedCandidates(expected) {
  if (typeof expected === 'boolean') {
    return [expected ? 1 : 0];
  }
  if (typeof expected !== 'string') {
    return typeof expected === 'number' ? [expected] : [];
  }
  const candidates = [expected];
  if (expected.trim() !== '' && !Number.isNaN(Number(expected))) {
    candidates.push(Number(expected));
  }
  if (expected === 'true' || expected === 'false') {
    candidates.push(expected === 'true' ? 1 : 0);
  }
  return candidates;
}

/** The value of a data property, written as in the index on it, so that SQLite can use the index. */
function valueExpression(property) {
  return `json_extract(doc, '${dataPath(property).replace(/'/g, "''")}')`;
}

/**
 * A value from a query as stored for a property of the given plain kind, as in applySelection:
 * text becomes a number or boolean where the property holds one. Undefined if no stored value can equal it.
 */
function plainValue(expected, kind) {
  if (kind === 'number') {
    if (typeof expected === 'number') {
      return expected;
    }
    if (typeof expected === 'string' && expected.trim() !== '' && !Number.isNaN(Number(expected))) {
      return Number(expected);
    }
  } else if (kind === 'boolean') {
    if (typeof expected === 'boolean' || expected === 'true' || expected === 'false') {
      return expected === true || expected === 'true' ? 1 : 0;
    }
  } else if (typeof expected === 'string') {
    return expected;
  }
  return undefined;
}

const NONE = { sql: '0', params: [] };

/** A filter on a property that holds a plain value of a known kind, compared directly. */
function plainFilterCondition(filter, kind) {
  const value = valueExpression(filter.property);
  if (filter.equals !== undefined) {
    const expected = plainValue(filter.equals, kind);
    return expected === undefined ? NONE : { sql: `${value} = ?`, params: [expected] };
  }
  if (filter.in !== undefined) {
    const candidates = filter.in.map(candidate => plainValue(candidate, kind)).filter(candidate => candidate !== undefined);
    return candidates.length ? { sql: `${value} IN (${candidates.map(() => '?').join(', ')})`, params: candidates } : NONE;
  }
  const parts = [];
  const params = [];
  for (const [bound, operator] of [[filter.from, '>='], [filter.to, '<=']]) {
    if (bound === undefined) {
      continue;
    }
    const expected = plainValue(bound, kind);
    if (expected === undefined) {
      return NONE;
    }
    parts.push(`${value} ${operator} ?`);
    params.push(expected);
  }
  return parts.length ? { sql: `(${parts.join(' AND ')})`, params } : NONE;
}

/** Order by a property that holds a plain value of a known kind: missing values last in both directions. */
function plainOrderTerms({ property, direction }) {
  return orderOf(valueExpression(property), direction);
}

/** Order by a column holding the value of a plain property, as plainOrderTerms. */
function keyOrderTerms({ column, direction }) {
  return orderOf(column, direction);
}

/** Missing values last, written so that an index on the same terms gives this order in both directions. */
function orderOf(value, direction) {
  return [`(${value} IS NULL) ASC`, `${value} ${direction === 'desc' ? 'DESC' : 'ASC'}`];
}

/**
 * Order terms for one property: missing values last in both directions, then numbers, text and
 * booleans as separate ranks, as in compareValues; lists and objects count as equal.
 */
function orderTerms({ property, direction }) {
  const path = dataPath(property).replace(/'/g, "''");
  const type = `json_type(doc, '${path}')`;
  const dir = direction === 'desc' ? 'DESC' : 'ASC';
  const rank = `CASE WHEN ${type} IN ${NUMERIC} THEN 0 WHEN ${type} = 'text' THEN 1 WHEN ${type} IN ${BOOLEAN} THEN 2 ELSE 3 END`;
  return [
    `(${type} IS NULL OR ${type} = 'null') ASC`,
    `${rank} ${dir}`,
    `CASE WHEN ${type} IN ('integer', 'real', 'text', 'true', 'false') THEN json_extract(doc, '${path}') END ${dir}`
  ];
}

export default SqliteRepository;
