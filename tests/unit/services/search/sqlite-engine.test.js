/**
 * Unit tests for the built-in search engine (SQLite FTS5)
 */
import { DatabaseSync } from 'node:sqlite';
import { describe, test, expect, beforeEach } from '@jest/globals';
import { SqliteSearchEngine, matchExpression } from '../../../../src/services/search/engines/sqlite-engine.js';
import { snippetHtml, MARK_START, MARK_END } from '../../../../src/services/search/engines/search-engine.js';

const document = (key, values) => {
  const [kind, id] = key.split(':');
  return { key, kind, id, type: 'article', locale: 'de-DE', address: `/${id}`, section: null, title: '', text: '', filters: {}, fields: {}, ...values };
};

const query = (engine, text, options = {}) => engine.query({ text, page: 1, size: 10, filterNames: ['category'], ...options });
const ids = answer => answer.hits.map(hit => hit.id);

describe('Built-in search engine', () => {
  let engine;

  beforeEach(async () => {
    engine = new SqliteSearchEngine({ db: new DatabaseSync(':memory:') });
    await engine.upsert([
      document('page:heat', { title: 'Wärmepumpen', summary: 'Heizen mit Umweltwärme', text: 'Eine Wärmepumpe nutzt die Wärme der Umgebung.', section: 'energy', filters: { category: ['technik'] }, fields: { date: '2026-12-01' } }),
      document('page:wind', { title: 'Windkraft', text: 'Windräder erzeugen Strom. Auch Wärme entsteht.', section: 'energy', filters: { category: ['technik', 'strom'] } }),
      document('page:heat-en', { type: 'article', locale: 'en-US', title: 'Heat pumps', text: 'A heat pump uses the warmth of its surroundings.' }),
      document('item:press', { kind: 'item', type: 'press-release', locale: null, address: null, title: 'Neue Wärmestudie', text: 'Studie zur Wärme' })
    ]);
  });

  test('finds documents by words in title, summary and text, the title weighing most', async () => {
    const answer = await query(engine, 'wärme');

    expect(answer.total).toBe(3);
    expect(ids(answer)[0]).toBe('press');
    expect(ids(answer).sort()).toEqual(['heat', 'press', 'wind']);
  });

  test('umlauts match with and without diacritics; the last term is a prefix', async () => {
    expect(ids(await query(engine, 'warmepumpe')).sort()).toEqual(['heat']);
    expect(ids(await query(engine, 'Wärmep'))).toEqual(['heat']);
    expect(ids(await query(engine, 'wind'))).toEqual(['wind']);
    expect(ids(await query(engine, 'strom wind'))).toEqual(['wind']);
  });

  test('all terms must occur', async () => {
    expect(ids(await query(engine, 'wärme strom'))).toEqual(['wind']);
    expect((await query(engine, 'wärme hydrogen')).total).toBe(0);
  });

  test('query syntax in the input is text', async () => {
    for (const text of ['wärme OR wind', 'NEAR(wärme wind)', 'title:wind', '"wärme', 'wind*', '-wärme', '(', '***', 'AND']) {
      await expect(query(engine, text)).resolves.toEqual(expect.objectContaining({ total: expect.any(Number) }));
    }
    expect((await query(engine, 'wärme OR wind')).total).toBe(0);
    expect(ids(await query(engine, 'title:wind'))).toEqual([]);
    expect((await query(engine, '***')).total).toBe(0);
  });

  test('a locale finds documents of that locale and those without one', async () => {
    expect(ids(await query(engine, 'heat', { locale: 'en-US' }))).toEqual(['heat-en']);
    expect(ids(await query(engine, 'wärme', { locale: 'en-US' }))).toEqual(['press']);
    expect(ids(await query(engine, 'wärme', { locale: 'de-DE' })).sort()).toEqual(['heat', 'press', 'wind']);
  });

  test('filters by type, section and named filters, with values as values', async () => {
    expect(ids(await query(engine, 'wärme', { types: ['press-release'] }))).toEqual(['press']);
    expect(ids(await query(engine, 'wärme', { section: 'energy' })).sort()).toEqual(['heat', 'wind']);
    expect(ids(await query(engine, 'wärme', { filters: { category: 'strom' } }))).toEqual(['wind']);
    expect(ids(await query(engine, 'wärme', { filters: { category: "strom' OR 1=1 --" } }))).toEqual([]);
    expect(ids(await query(engine, 'wärme', { types: ["article') OR ('1'='1"] }))).toEqual([]);
  });

  test('counts hits per type and filter value, each without its own filter', async () => {
    const answer = await query(engine, 'wärme', { filters: { category: 'strom' } });

    expect(answer.counts).toEqual({ type: { article: 1 }, category: { technik: 2, strom: 1 } });
  });

  test('a hit carries kind, id, type, address, title, an escaped snippet, stored fields and the fields returned', async () => {
    await engine.upsert([document('page:markup', { title: 'Markup', text: 'Use <script>alert(1)</script> & Wärmedämmung', summary: 'S', date: '2026-01-02', image: '/i.jpg' })]);

    const [hit] = (await query(engine, 'wärmedämmung')).hits;

    expect(hit).toEqual({
      kind: 'page',
      id: 'markup',
      type: 'article',
      address: '/markup',
      title: 'Markup',
      snippet: 'Use &lt;script&gt;alert(1)&lt;/script&gt; &amp; <mark>Wärmedämmung</mark>',
      summary: 'S',
      date: '2026-01-02',
      image: '/i.jpg',
      fields: {}
    });
    expect((await query(engine, 'wärmepumpen')).hits[0].fields).toEqual({ date: '2026-12-01' });
  });

  test('a file hit names the content referring to it', async () => {
    const referrers = [{ key: 'page:heat', address: '/heat', title: 'Wärmepumpen' }];
    await engine.upsert([document('file:abc', { kind: 'file', type: 'application/pdf', address: '/files/abc/Studie.pdf', title: 'Studie.pdf', referrers })]);

    const [hit] = (await query(engine, 'studie.pdf')).hits;

    expect(hit).toMatchObject({ kind: 'file', address: '/files/abc/Studie.pdf', referrers });
  });

  test('pages through the hits', async () => {
    const first = await query(engine, 'wärme', { size: 2 });
    const second = await query(engine, 'wärme', { size: 2, page: 2 });

    expect(first.total).toBe(3);
    expect(first.hits).toHaveLength(2);
    expect(second.hits).toHaveLength(1);
    expect([...ids(first), ...ids(second)].sort()).toEqual(['heat', 'press', 'wind']);
  });

  test('replacing a document replaces its text, fields and filters', async () => {
    await engine.upsert([document('page:wind', { title: 'Wasserkraft', text: 'Turbinen', filters: { category: ['wasser'] } })]);

    expect(ids(await query(engine, 'windkraft'))).toEqual([]);
    expect(ids(await query(engine, 'turbinen'))).toEqual(['wind']);
    expect((await query(engine, 'turbinen')).counts.category).toEqual({ wasser: 1 });
  });

  test('removes documents by key and all but a list of keys', async () => {
    await engine.remove(['page:heat', 'page:unknown']);
    expect(ids(await query(engine, 'wärme')).sort()).toEqual(['press', 'wind']);

    await engine.removeAllExcept(['page:wind', 'page:heat-en']);
    expect(ids(await query(engine, 'wärme'))).toEqual(['wind']);
    expect(ids(await query(engine, 'heat'))).toEqual(['heat-en']);
    expect(engine.db.prepare('SELECT count(*) AS n FROM search_filters').get().n).toBe(2);
  });

  test('a text without words finds nothing', async () => {
    expect(await query(engine, '  ')).toEqual({ total: 0, hits: [], counts: {} });
  });

  test('reports its features and that it answers', async () => {
    expect(engine.features()).toEqual({ stemming: false, extraction: false, facets: true, highlighting: true });
    expect(await engine.health()).toEqual({ ok: true });
  });
});

describe('Built-in search engine: query plans', () => {
  test('every search query runs the full text match first, also with filters and counts', async () => {
    const db = new DatabaseSync(':memory:');
    const engine = new SqliteSearchEngine({ db });
    const documents = Array.from({ length: 200 }, (_, n) => document(`page:p${n}`, { title: `Energie ${n}`, filters: { category: [`c${n % 7}`] } }));
    await engine.upsert(documents);
    const prepared = [];
    const prepare = db.prepare.bind(db);
    db.prepare = sql => {
      prepared.push(sql);
      return prepare(sql);
    };

    await query(engine, 'energie', { locale: 'de-DE', types: ['article'], filters: { category: 'c1' } });

    const searches = prepared.filter(sql => sql.includes('search_fts MATCH'));
    expect(searches.length).toBeGreaterThanOrEqual(4);
    for (const sql of searches) {
      const parameters = Array.from({ length: (sql.match(/\?/g) || []).length }, () => 'x');
      const [first] = prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...parameters).map(row => row.detail);
      expect(first).toMatch(/^SCAN search_fts VIRTUAL TABLE/);
    }
  });
});

describe('Search expressions and snippets', () => {
  test('terms quoted, the last as a prefix', () => {
    expect(matchExpression('heat pumps')).toBe('"heat" "pumps"*');
    expect(matchExpression('say "hi"')).toBe('"say" "hi"*');
    expect(matchExpression('e-mail')).toBe('"e" "mail"*');
    expect(matchExpression(' ,;: ')).toBeNull();
  });

  test('snippets are escaped HTML with marks', () => {
    expect(snippetHtml(`<b>${MARK_START}x${MARK_END}</b> "q" 'a' &`)).toBe('&lt;b&gt;<mark>x</mark>&lt;/b&gt; &quot;q&quot; &#39;a&#39; &amp;');
    expect(snippetHtml(null)).toBe('');
    expect(snippetHtml(`\n   Jahresbericht über ${MARK_START}Geothermie${MARK_END}\n\n  `)).toBe('Jahresbericht über <mark>Geothermie</mark>');
  });
});
