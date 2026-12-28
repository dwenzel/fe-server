/**
 * The shared repository tests, run against SQLite in memory and in a file,
 * and tests of what only the SQLite repository does.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, test, expect, afterAll } from '@jest/globals';
import { DatabaseSync } from 'node:sqlite';
import { SqliteRepository, dataPath } from '../../../../src/services/storage/sqlite-repository.js';
import { describeRepository } from './repository-contract.js';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fe-server-sqlite-'));
let count = 0;
const fileLocation = () => path.join(directory, `content-${++count}.sqlite`);

afterAll(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

describeRepository('SqliteRepository in memory', () => new SqliteRepository(), repository => repository.close());

describeRepository(
  'SqliteRepository in a file',
  () => new SqliteRepository({ location: fileLocation() }),
  repository => repository.close()
);

// The effective locale is kept by triggers that must give the same result with recursive triggers on
describeRepository('SqliteRepository with recursive triggers', () => {
  const repository = new SqliteRepository();
  repository.db.exec('PRAGMA recursive_triggers = ON');
  return repository;
}, repository => repository.close());

describe('SqliteRepository', () => {
  test('keeps the content when the database file is opened again', async () => {
    const location = fileLocation();
    const first = new SqliteRepository({ location });
    const page = { id: 'p1', isRoot: true, slug: '' };
    const item = { id: 'i1', type: 'text', data: { text: 'kept' } };
    await first.replacePage(page, { slots: { main: [{ item: item.id }] }, embedded: [{ item, slots: {}, holder: { kind: 'page', id: page.id } }] });
    await first.putShared('labels', 'de-DE', { more: 'mehr' });
    first.close();

    const second = new SqliteRepository({ location });
    expect(await second.rootPage()).toEqual(page);
    expect(await second.getItem(item.id)).toEqual(item);
    expect(await second.slotsOf('page', page.id)).toEqual({ main: [{ item: item.id }] });
    expect(await second.getShared('labels', 'de-DE')).toEqual({ more: 'mehr' });
    second.close();
  });

  test('adds the locale column to a database created without it, and selects by locale', async () => {
    const location = fileLocation();
    const old = new DatabaseSync(location);
    old.exec(`CREATE TABLE pages (id TEXT PRIMARY KEY, parent TEXT, slug TEXT, is_root INTEGER NOT NULL DEFAULT 0, type TEXT NOT NULL, doc TEXT NOT NULL) STRICT`);
    const insert = old.prepare('INSERT INTO pages (id, parent, slug, is_root, type, doc) VALUES (?, ?, ?, ?, ?, ?)');
    const root = { id: 'root', isRoot: true, slug: '', locale: 'de-DE' };
    const article = { id: 'a1', parent: 'root', slug: 'a1', type: 'article' };
    insert.run(root.id, null, '', 1, 'default', JSON.stringify(root));
    insert.run(article.id, 'root', 'a1', 0, 'article', JSON.stringify(article));
    old.close();

    const repository = new SqliteRepository({ location });
    const columns = repository.db.prepare('PRAGMA table_xinfo(pages)').all().map(column => column.name);
    expect(columns).toContain('locale');
    expect((await repository.selectPages({ pick: 'pages', type: 'article' }, ['article'], {}, { locale: 'de-DE' })).entries).toEqual([article]);
    repository.close();

    // Opened again, the column is kept and not added twice
    const again = new SqliteRepository({ location });
    expect((await again.selectPages({ pick: 'pages', type: 'article' }, ['article'], {}, { locale: 'en-US' })).total).toBe(0);
    again.close();
  });

  describe('effective locale in page_locales', () => {
    const pages = [
      { id: 'root', isRoot: true, slug: '' },
      { id: 'de', parent: 'root', slug: 'de', locale: 'de-DE' },
      { id: 'en', parent: 'root', slug: 'en', locale: 'en-US' },
      { id: 'd1', parent: 'de', slug: 'd1', type: 'article' },
      { id: 'd2', parent: 'd1', slug: 'd2', type: 'article' },
      { id: 'e1', parent: 'en', slug: 'e1', type: 'article' },
      { id: 'own', parent: 'de', slug: 'own', type: 'article', locale: 'en-GB' },
      { id: 'orphan', parent: 'missing', slug: 'orphan', type: 'article' }
    ];
    const expected = { root: null, de: 'de-DE', en: 'en-US', d1: 'de-DE', d2: 'de-DE', e1: 'en-US', own: 'en-GB', orphan: null };
    const articles = async (repository, locale) =>
      (await repository.selectPages({ pick: 'pages', type: 'article' }, ['article'], {}, { locale })).entries.map(page => page.id).sort();
    const stored = repository => Object.fromEntries(repository.db.prepare('SELECT id, effective_locale FROM page_locales').all()
      .map(row => [row.id, row.effective_locale]));
    const schemaNames = repository => repository.db.prepare("SELECT name FROM sqlite_master WHERE name LIKE '%effective%' OR name LIKE 'page_locales%' ORDER BY name").all()
      .map(row => row.name);

    /** A file as an earlier version left it: with the virtual locale column, and optionally with the stored column of version 1. */
    const earlierFile = (withColumn) => {
      const location = fileLocation();
      const old = new DatabaseSync(location);
      old.exec(`CREATE TABLE pages (id TEXT PRIMARY KEY, parent TEXT, slug TEXT, is_root INTEGER NOT NULL DEFAULT 0, type TEXT NOT NULL, doc TEXT NOT NULL) STRICT;
        ALTER TABLE pages ADD COLUMN locale TEXT GENERATED ALWAYS AS (json_extract(doc, '$.locale')) VIRTUAL`);
      const insert = old.prepare('INSERT INTO pages (id, parent, slug, is_root, type, doc) VALUES (?, ?, ?, ?, ?, ?)');
      for (const page of pages) {
        insert.run(page.id, page.parent ?? null, page.slug, page.isRoot ? 1 : 0, page.type ?? 'default', JSON.stringify(page));
      }
      if (withColumn) {
        old.exec(`ALTER TABLE pages ADD COLUMN effective_locale TEXT;
          UPDATE pages SET effective_locale = 'stale';
          CREATE INDEX pages_effective_locale ON pages (effective_locale, type);
          CREATE TRIGGER pages_effective_locale_insert_v1 AFTER INSERT ON pages BEGIN UPDATE pages SET effective_locale = 'stale' WHERE id = NEW.id; END;
          CREATE TRIGGER pages_effective_locale_update_v1 AFTER UPDATE OF doc, parent ON pages BEGIN UPDATE pages SET effective_locale = 'stale' WHERE id = NEW.id; END;`);
      }
      old.close();
      return location;
    };

    for (const [name, withColumn] of [['created before the effective locale', false], ['with the stored column of version 1', true]]) {
      test(`fills page_locales of a file ${name}, and keeps it current afterwards`, async () => {
        const location = earlierFile(withColumn);

        const repository = new SqliteRepository({ location });
        expect(stored(repository)).toEqual(expected);
        expect(repository.db.prepare('PRAGMA table_xinfo(pages)').all().map(column => column.name)).not.toContain('effective_locale');
        expect(schemaNames(repository)).toEqual([
          'page_locales', 'page_locales_adopt_v2', 'page_locales_delete_v2', 'page_locales_effective', 'page_locales_inherit_v2',
          'page_locales_insert_v2', 'page_locales_orphan_v2', 'page_locales_parent', 'page_locales_update_v2'
        ]);
        expect(await articles(repository, 'de-DE')).toEqual(['d1', 'd2']);
        await repository.replacePage({ ...pages[3], parent: 'en' }, null);
        expect(await articles(repository, 'en-US')).toEqual(['d1', 'd2', 'e1']);
        repository.close();

        // Opened again, nothing is added twice and the content is kept
        const again = new SqliteRepository({ location });
        expect(await articles(again, 'en-US')).toEqual(['d1', 'd2', 'e1']);
        expect(schemaNames(again)).toHaveLength(9);
        again.close();
      });
    }

    test('removes the column of version 1 again when it reappears after a rollback, keeping page_locales', async () => {
      const location = fileLocation();
      const first = new SqliteRepository({ location });
      for (const page of pages) {
        await first.replacePage(page, null);
      }
      // As the earlier version does on open: it adds its column and triggers next to the table
      first.db.exec(`ALTER TABLE pages ADD COLUMN effective_locale TEXT;
        CREATE TRIGGER pages_effective_locale_update_v1 AFTER UPDATE OF doc, parent ON pages BEGIN UPDATE pages SET effective_locale = 'x' WHERE id = NEW.id; END;`);
      await first.replacePage({ ...pages[4], parent: 'en' }, null);
      first.close();

      const again = new SqliteRepository({ location });
      expect(again.db.prepare('PRAGMA table_xinfo(pages)').all().map(column => column.name)).not.toContain('effective_locale');
      expect(schemaNames(again)).toHaveLength(9);
      expect(stored(again)).toEqual({ ...expected, d2: 'en-US' });
      again.close();
    });

    test('leaves the row of a page untouched when a write changes neither its parent nor its locale', async () => {
      const repository = new SqliteRepository();
      for (const page of pages) {
        await repository.replacePage(page, null);
      }
      repository.db.prepare("UPDATE page_locales SET effective_locale = 'marker' WHERE id = 'd2'").run();

      await repository.replacePage({ ...pages[4], name: 'changed', data: { x: 1 } }, null);
      expect(stored(repository).d2).toBe('marker');

      await repository.replacePage({ ...pages[4], locale: 'fr-FR' }, null);
      expect(stored(repository).d2).toBe('fr-FR');
      await repository.replacePage(pages[4], null);
      expect(stored(repository).d2).toBe('de-DE');
      repository.close();
    });
  });

  test('keeps the effective locale current for a writer that does not know about it', async () => {
    const repository = new SqliteRepository();
    const db = repository.db;
    const insert = db.prepare('INSERT INTO pages (id, parent, type, doc) VALUES (?, ?, ?, ?)');
    insert.run('de', null, 'default', JSON.stringify({ id: 'de', locale: 'de-DE' }));
    insert.run('a1', 'de', 'article', JSON.stringify({ id: 'a1', parent: 'de', type: 'article' }));
    db.prepare("UPDATE pages SET doc = json_set(doc, '$.locale', 'de-AT') WHERE id = 'de'").run();

    expect((await repository.selectPages({ pick: 'pages', type: 'article' }, ['article'], {}, { locale: 'de-AT' })).total).toBe(1);
    repository.close();
  });

  test('leaves the stored content unchanged when a write fails', async () => {
    const repository = new SqliteRepository();
    const page = { id: 'p1', name: 'before' };
    const item = { id: 'i1', type: 'text' };
    await repository.replacePage(page, { slots: { main: [{ item: item.id }] }, embedded: [{ item, slots: {}, holder: { kind: 'page', id: page.id } }] });

    // The same embedded item twice violates the primary key
    const twice = { slots: { main: [{ item: 'i2' }, { item: 'i2' }] }, embedded: [
      { item: { id: 'i2', type: 'text' }, slots: {}, holder: { kind: 'page', id: page.id } },
      { item: { id: 'i2', type: 'text' }, slots: {}, holder: { kind: 'page', id: page.id } }
    ] };
    await expect(repository.replacePage({ ...page, name: 'after' }, twice)).rejects.toThrow();

    expect(await repository.getPage(page.id)).toEqual(page);
    expect(await repository.getItem(item.id)).toEqual(item);
    expect(await repository.getItem('i2')).toBeNull();
    expect(await repository.slotsOf('page', page.id)).toEqual({ main: [{ item: item.id }] });
    repository.close();
  });

  test('a read during a write returns the state before it, and the state after it once committed', async () => {
    const location = fileLocation();
    const writer = new SqliteRepository({ location });
    const reader = new SqliteRepository({ location });
    await writer.replacePage({ id: 'p1', name: 'before' }, null);

    writer.db.exec('BEGIN IMMEDIATE');
    writer.db.prepare("UPDATE pages SET doc = json_set(doc, '$.name', 'after') WHERE id = 'p1'").run();
    expect((await reader.getPage('p1')).name).toBe('before');
    writer.db.exec('COMMIT');
    expect((await reader.getPage('p1')).name).toBe('after');

    writer.close();
    reader.close();
  });

  test('a transaction interrupted before commit leaves the state before it', async () => {
    const location = fileLocation();
    const first = new SqliteRepository({ location });
    await first.replacePage({ id: 'p1', name: 'before' }, null);
    first.db.exec('BEGIN IMMEDIATE');
    first.db.prepare("UPDATE pages SET doc = json_set(doc, '$.name', 'after') WHERE id = 'p1'").run();
    first.db.prepare("INSERT INTO items (id, type, doc) VALUES ('i1', 'text', '{}')").run();
    // closing without commit, as when the process stops
    first.close();

    const second = new SqliteRepository({ location });
    expect((await second.getPage('p1')).name).toBe('before');
    expect(await second.getItem('i1')).toBeNull();
    second.close();
  });

  test('creates an index on type and a plain property when a selection first uses it, and answers from it', async () => {
    const repository = new SqliteRepository();
    await repository.replaceIndependentItem({ item: { id: 'i1', type: 'news', data: { date: '2026-01-01' } }, slots: {}, embedded: [] });
    const selection = { pick: 'items', type: 'news', filter: [{ property: 'date', from: '2026-01-01' }], order: [{ property: 'date', direction: 'desc' }], limit: 10 };

    expect((await repository.selectItems(selection, ['news'], { date: 'string' })).total).toBe(1);

    const indexes = repository.db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND name LIKE 'items_by_%'").all();
    expect(indexes).toHaveLength(1);
    expect(indexes[0].sql).toContain('json_extract(doc, \'$.data."date"\')');
    const expression = "json_extract(doc, '$.data.\"date\"')";
    const plan = repository.db.prepare(`EXPLAIN QUERY PLAN SELECT doc FROM items WHERE holder_kind IS NULL AND type IN (?)
      AND ${expression} >= ? ORDER BY ${expression} DESC NULLS LAST, id ASC LIMIT 10`).all('news', '2026-01-01');
    expect(plan.map(row => row.detail).join(' ')).toContain(indexes[0].name);
    repository.close();
  });

  test('picks the rows of several types each through the index of the ordering, sorting only the merged rows', async () => {
    const repository = new SqliteRepository();
    const captured = [];
    const prepare = repository.db.prepare.bind(repository.db);
    repository.db.prepare = sql => {
      if (sql.includes('UNION ALL')) {
        captured.push(sql);
      }
      return prepare(sql);
    };
    for (const direction of ['asc', 'desc']) {
      captured.length = 0;
      const selection = { pick: 'pages', type: ['article', 'event'], filter: [{ property: 'categories', equals: 'a' }], order: [{ property: 'date', direction }], limit: 6 };
      await repository.selectPages(selection, ['article', 'event'], { date: 'string' }, { locale: 'de-DE' });
      expect(captured).toHaveLength(1);

      const perType = ['de-DE', 'page', 'categories', 'a', 6];
      const plan = prepare(`EXPLAIN QUERY PLAN ${captured[0]}`).all(perType[0], 'article', ...perType.slice(1), perType[0], 'event', ...perType.slice(1), 6, 0);
      const details = plan.map(row => row.detail);
      expect({ direction, searches: details.filter(detail => /SEARCH pages USING INDEX pages_order_/.test(detail)).length })
        .toEqual({ direction, searches: 2 });
      expect(plan.filter(row => row.detail.includes('TEMP B-TREE')).map(row => row.parent)).toEqual([0]);
    }
    expect(repository.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'index' AND name LIKE 'pages_order_%'").get().n).toBe(2);
    repository.close();
  });

  test('counts the pages below a page starting from the subtree when it is smaller than the pages of the types, else from the pages of the types', async () => {
    const repository = new SqliteRepository();
    const write = (id, parent, type) => repository.replacePage({ id, parent, slug: id, type, data: { categories: ['a'] } }, null);
    await write('section', null, 'default');
    for (let i = 0; i < 3; i++) {
      await write(`a${i}`, 'section', 'article');
    }
    for (let i = 0; i < 2; i++) {
      await write(`e${i}`, 'section', 'event');
    }
    for (let i = 0; i < 40; i++) {
      await write(`d${i}`, 'section', 'default');
    }
    for (let i = 0; i < 60; i++) {
      await write(`x${i}`, null, 'article');
    }
    const prepare = repository.db.prepare.bind(repository.db);
    const counted = async (type) => {
      const counts = [];
      repository.db.prepare = sql => {
        const statement = prepare(sql);
        return sql.startsWith('SELECT count(*) AS total') ? { get: (...args) => { counts.push([sql, args]); return statement.get(...args); } } : statement;
      };
      const result = await repository.selectPages({ pick: 'pages', type, filter: [{ property: 'categories', equals: 'a' }], below: 'section' }, [type], {}, { locale: undefined });
      repository.db.prepare = prepare;
      const [sql, args] = counts[0];
      return { total: result.total, sql, plan: prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map(row => row.detail) };
    };

    // 45 pages below the section, 63 articles: the count starts from the subtree
    const articles = await counted('article');
    expect(articles.total).toBe(3);
    expect(articles.sql).toContain('CROSS JOIN');
    expect(articles.plan.findIndex(detail => detail.includes('json_each'))).toBeLessThan(articles.plan.findIndex(detail => /SEARCH pages|SCAN pages/.test(detail)));

    // 45 pages below the section, 2 events: the count starts from the events
    const events = await counted('event');
    expect(events.total).toBe(2);
    expect(events.sql).not.toContain('CROSS JOIN');
    expect(events.plan.findIndex(detail => /SEARCH pages|SCAN pages/.test(detail))).toBeLessThan(events.plan.findIndex(detail => detail.includes('json_each')));
    repository.close();
  });

  test('keeps the subtree of a selection until the next write, which it then follows', async () => {
    const repository = new SqliteRepository();
    const write = (id, parent) => repository.replacePage({ id, parent, slug: id, type: 'article', data: {} }, null);
    await write('section', null);
    await write('a', 'section');
    const below = async () => (await repository.selectPages({ pick: 'pages', type: 'article', below: 'section' }, ['article'])).entries.map(page => page.id).sort();
    const walked = new Map();
    const statement = repository.statement.bind(repository);
    repository.statement = sql => {
      const prepared = statement(sql);
      if (!sql.includes('WITH RECURSIVE below')) {
        return prepared;
      }
      return { get: (...args) => { walked.set(args[0], (walked.get(args[0]) || 0) + 1); return prepared.get(...args); } };
    };

    expect(await below()).toEqual(['a']);
    expect(await below()).toEqual(['a']);
    expect(walked.get('section')).toBe(1);

    await write('b', 'section');
    expect(await below()).toEqual(['a', 'b']);
    await repository.removePage('a');
    expect(await below()).toEqual(['b']);
    expect(walked.get('section')).toBe(3);
    repository.close();
  });

  test('creates no index for a property without a plain kind', async () => {
    const repository = new SqliteRepository();
    await repository.selectItems({ pick: 'items', type: 'news', order: [{ property: 'tags' }] }, ['news']);

    expect(repository.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name LIKE 'items_by_%'").get().n).toBe(0);
    repository.close();
  });

  describe('value table', () => {
    const valuesOf = (repository, kind) => repository.db
      .prepare('SELECT property, type, value, id FROM selection_values WHERE kind = ? ORDER BY id, property, type, value').all(kind)
      .map(row => ({ ...row }));
    const filter = (property, value) => ({ pick: 'items', type: 'news', filter: [{ property, equals: value }] });

    test('lists a property and fills its values on the first selection that filters on it, then follows writes', async () => {
      const repository = new SqliteRepository();
      const write = data => repository.replaceIndependentItem({ item: { id: 'i1', type: 'news', data }, slots: {}, embedded: [] });
      await write({ tags: ['a', 2, true, null, { x: 1 }, ['n']] });
      expect(valuesOf(repository, 'item')).toEqual([]);

      expect((await repository.selectItems(filter('tags', 'a'), ['news'])).total).toBe(1);
      expect(repository.db.prepare('SELECT kind, property, path FROM selection_properties').all().map(row => ({ ...row })))
        .toEqual([{ kind: 'item', property: 'tags', path: '$.data."tags"' }]);
      expect(valuesOf(repository, 'item')).toEqual([
        { property: 'tags', type: 'integer', value: 2, id: 'i1' },
        { property: 'tags', type: 'text', value: 'a', id: 'i1' },
        { property: 'tags', type: 'true', value: 1, id: 'i1' }
      ]);

      await write({ tags: 'b' });
      expect(valuesOf(repository, 'item')).toEqual([{ property: 'tags', type: 'text', value: 'b', id: 'i1' }]);
      await write({ tags: { b: 'b' } });
      expect(valuesOf(repository, 'item')).toEqual([]);
      await write({ tags: ['c'] });
      await repository.removeIndependentItem('i1');
      expect(valuesOf(repository, 'item')).toEqual([]);
      repository.close();
    });

    test('keeps values of independent items only, and of pages apart', async () => {
      const repository = new SqliteRepository();
      await repository.selectItems(filter('tags', 'a'), ['news']);
      await repository.selectPages({ pick: 'pages', type: 'article', filter: [{ property: 'tags', equals: 'a' }] }, ['article']);
      const embedded = { id: 'e1', type: 'news', data: { tags: ['a'] } };
      await repository.replacePage({ id: 'p1', type: 'article', data: { tags: ['p'] } }, { slots: { main: [{ item: 'e1' }] }, embedded: [{ item: embedded, slots: {}, holder: { kind: 'page', id: 'p1' } }] });
      await repository.replaceIndependentItem({ item: { id: 'i1', type: 'news', data: { tags: ['i'] } }, slots: {}, embedded: [] });

      expect(valuesOf(repository, 'item')).toEqual([{ property: 'tags', type: 'text', value: 'i', id: 'i1' }]);
      expect(valuesOf(repository, 'page')).toEqual([{ property: 'tags', type: 'text', value: 'p', id: 'p1' }]);

      await repository.removePage('p1');
      expect(valuesOf(repository, 'page')).toEqual([]);
      repository.close();
    });

    test('keeps the values current for a writer that does not know about them', async () => {
      const repository = new SqliteRepository();
      await repository.selectItems(filter('tags', 'a'), ['news']);
      repository.db.prepare("INSERT INTO items (id, type, doc) VALUES ('i1', 'news', ?)").run(JSON.stringify({ id: 'i1', type: 'news', data: { tags: ['a'] } }));

      expect((await repository.selectItems(filter('tags', 'a'), ['news'])).total).toBe(1);
      repository.db.prepare("UPDATE items SET doc = json_set(doc, '$.data.tags', json('[\"b\"]')) WHERE id = 'i1'").run();
      expect((await repository.selectItems(filter('tags', 'a'), ['news'])).total).toBe(0);
      expect((await repository.selectItems(filter('tags', 'b'), ['news'])).total).toBe(1);
      repository.close();
    });

    test('answers without the values while another connection writes, and lists the property next time', async () => {
      const location = fileLocation();
      const writer = new SqliteRepository({ location });
      const reader = new SqliteRepository({ location });
      await writer.replaceIndependentItem({ item: { id: 'i1', type: 'news', data: { tags: ['a'] } }, slots: {}, embedded: [] });

      writer.db.exec('BEGIN IMMEDIATE');
      expect((await reader.selectItems(filter('tags', 'a'), ['news'])).total).toBe(1);
      expect(reader.db.prepare('SELECT count(*) AS n FROM selection_properties').get().n).toBe(0);
      writer.db.exec('COMMIT');

      expect((await reader.selectItems(filter('tags', 'a'), ['news'])).total).toBe(1);
      expect(reader.db.prepare('SELECT count(*) AS n FROM selection_properties').get().n).toBe(1);

      // The other connection keeps the values of the listed property current
      await writer.replaceIndependentItem({ item: { id: 'i2', type: 'news', data: { tags: ['a'] } }, slots: {}, embedded: [] });
      expect((await reader.selectItems(filter('tags', 'a'), ['news'])).total).toBe(2);
      writer.close();
      reader.close();
    });

    test('answers the rows from the values, without reading each candidate', async () => {
      const repository = new SqliteRepository();
      const prepared = [];
      const prepare = repository.db.prepare.bind(repository.db);
      repository.db.prepare = sql => {
        prepared.push(sql);
        return prepare(sql);
      };
      await repository.selectItems(filter('tags', 'a'), ['news']);
      const selects = prepared.filter(sql => sql.includes('FROM items WHERE'));

      expect(selects).toHaveLength(2);
      expect(selects.join('\n')).toContain('selection_values');
      expect(selects.join('\n')).not.toContain('json_each');
      repository.close();
    });
  });

  test('can be closed more than once', () => {
    const repository = new SqliteRepository();
    repository.close();
    expect(() => repository.close()).not.toThrow();
  });

  test('quotes the keys of a data path', () => {
    expect(dataPath('date')).toBe('$.data."date"');
    expect(dataPath('author.name')).toBe('$.data."author"."name"');
    expect(dataPath('odd"key')).toBe('$.data."odd\\"key"');
  });
});
