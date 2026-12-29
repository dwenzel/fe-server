/**
 * Unit tests for selections: format, checks on write and resolution
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, beforeEach, jest, expect } from '@jest/globals';
import { TypeRegistry } from '../../../../src/services/types/type-registry.js';
import { ContentStore } from '../../../../src/services/content/content-store.js';
import { SelectionResolver, compareValues, applySelection, plainKindOf, resolveRelativeBounds } from '../../../../src/services/content/selections.js';
import PagesMiddleware from '../../../../src/middleware/pages.js';

const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };

const newsSchema = {
  type: 'object',
  properties: { date: { type: 'string', format: 'date' }, category: { type: 'string' }, tags: { type: 'array' }, rank: { type: 'integer' } }
};

const registry = new TypeRegistry([
  { name: 'default', kind: 'page', slots: { main: {} } },
  { name: 'section', kind: 'page', schema: { type: 'object', properties: { teaser: { $ref: 'selection' } } }, slots: { main: {} } },
  { name: 'article', kind: 'page', schema: { type: 'object', properties: { date: { type: 'string' } } }, slots: { main: {} } },
  { name: 'report', kind: 'page', base: 'article' },
  { name: 'news', kind: 'item', schema: newsSchema },
  { name: 'news-press', kind: 'item', base: 'news' },
  { name: 'news-event', kind: 'item', base: 'news' },
  { name: 'text', kind: 'item' },
  { name: 'list', kind: 'item', schema: { type: 'object', required: ['entries'], properties: { entries: { $ref: 'selection' } } } }
]);

describe('Selections', () => {
  let store;
  let pages;
  let resolver;

  beforeEach(async () => {
    store = new ContentStore(registry);
    pages = new PagesMiddleware(mockLogger, store);
    resolver = new SelectionResolver(registry, store, pages);
  });

  const addItem = async (type, data) => {
    const item = { id: uuidv4(), type, data };
    const result = await store.prepareIndependentItem(item);
    expect(result.violations).toEqual([]);
    await store.applyIndependentItem(result.plan);
    return item;
  };

  const addPage = async (page) => {
    const req = { body: page, params: { id: page.id }, method: 'POST' };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    let created;
    await pages.validatePage(req, res, () => { created = pages.createPage(req, res); });
    await created;
    expect(res.status).toHaveBeenCalledWith(201);
    return page;
  };

  const ids = (result) => result.entries.map(entry => entry.id);

  describe('format and checks on write', () => {
    test('a type definition declares a selection property', async () => {
      expect(registry.get('item', 'list').selections).toEqual(['entries']);
      expect(registry.get('page', 'section').selections).toEqual(['teaser']);
      expect(registry.get('item', 'news').selections).toEqual([]);
    });

    test('stores an item with the latest five entries of a category', async () => {
      const result = await store.prepareIndependentItem({
        id: uuidv4(),
        type: 'list',
        data: {
          entries: {
            pick: 'items',
            type: 'news',
            filter: [{ property: 'category', equals: 'sport' }],
            order: [{ property: 'date', direction: 'desc' }],
            limit: 5
          }
        }
      });

      expect(result.violations).toEqual([]);
    });

    test('names an undefined type of the kind it picks', async () => {
      const result = await store.prepareIndependentItem({ id: uuidv4(), type: 'list', data: { entries: { pick: 'pages', type: 'news' } } });

      expect(result.violations).toEqual([{ location: '/data/entries/type', message: 'undefined page type "news"' }]);
    });

    test('a list of types names each undefined type; an empty list is a violation', async () => {
      const listed = await store.prepareIndependentItem({ id: uuidv4(), type: 'list', data: { entries: { pick: 'items', type: ['news', 'blog', 'text'] } } });
      expect(listed.violations).toEqual([{ location: '/data/entries/type/1', message: 'undefined item type "blog"' }]);

      const empty = await store.prepareIndependentItem({ id: uuidv4(), type: 'list', data: { entries: { pick: 'items', type: [] } } });
      expect(empty.violations.length).toBeGreaterThan(0);
      expect(empty.violations.every(v => v.location.startsWith('/data/entries/type'))).toBe(true);

      const twice = await store.prepareIndependentItem({ id: uuidv4(), type: 'list', data: { entries: { pick: 'items', type: ['news', 'news'] } } });
      expect(twice.violations.length).toBeGreaterThan(0);
    });

    test('lists every violation of a malformed selection', async () => {
      const result = await store.prepareIndependentItem({
        id: uuidv4(),
        type: 'list',
        data: { entries: { pick: 'items', type: 'news', filter: [{ equals: 'x' }], order: [{ property: 'date', direction: 'down' }] } }
      });

      expect(result.violations).toEqual([
        { location: '/data/entries/filter/0/property', message: "must have required property 'property'" },
        { location: '/data/entries/order/0/direction', message: 'must be equal to one of the allowed values' }
      ]);
    });

    test('a selection names its entries by id, with or without a type', async () => {
      for (const entries of [{ pick: 'pages', ids: [uuidv4(), uuidv4()] }, { pick: 'items', type: 'news', ids: [uuidv4()], limit: 1 }]) {
        const result = await store.prepareIndependentItem({ id: uuidv4(), type: 'list', data: { entries } });
        expect(result.violations).toEqual([]);
      }
    });

    test('ids are a non-empty list of distinct UUIDs, and a selection states a type or ids', async () => {
      const id = uuidv4();
      for (const entries of [
        { pick: 'pages', ids: [] },
        { pick: 'pages', ids: ['page-1'] },
        { pick: 'pages', ids: [id, id] },
        { pick: 'pages' }
      ]) {
        const result = await store.prepareIndependentItem({ id: uuidv4(), type: 'list', data: { entries } });
        expect({ entries, invalid: result.violations.length > 0 }).toEqual({ entries, invalid: true });
      }
    });

    test('a filter compares in exactly one way, and only pages are limited to a branch', async () => {
      const result = await store.prepareIndependentItem({
        id: uuidv4(),
        type: 'list',
        data: { entries: { pick: 'items', type: 'news', filter: [{ property: 'a', equals: 1, in: [1] }, { property: 'b' }], below: uuidv4() } }
      });

      expect(result.violations.map(v => v.location)).toEqual(['/data/entries/filter/0', '/data/entries/filter/1', '/data/entries/below']);
    });

    test('a range bound may be relative to the day of delivery', async () => {
      for (const filter of [
        [{ property: 'date', from: { today: 0 } }],
        [{ property: 'date', to: { today: -30 } }],
        [{ property: 'date', from: { today: -7 }, to: { today: 7 } }],
        [{ property: 'date', from: '2026-01-01', to: { today: 0 } }]
      ]) {
        const result = await store.prepareIndependentItem({ id: uuidv4(), type: 'list', data: { entries: { pick: 'items', type: 'news', filter } } });
        expect({ filter, violations: result.violations }).toEqual({ filter, violations: [] });
      }
    });

    test('a relative date is a whole number of days, and only a range bound', async () => {
      for (const [filter, location] of [
        [{ property: 'date', equals: { today: 0 } }, '/data/entries/filter/0/equals'],
        [{ property: 'date', in: [{ today: 0 }] }, '/data/entries/filter/0/in/0'],
        [{ property: 'date', from: { today: 1.5 } }, '/data/entries/filter/0/from'],
        [{ property: 'date', to: { today: 0, unit: 'week' } }, '/data/entries/filter/0/to'],
        [{ property: 'date', from: {} }, '/data/entries/filter/0/from']
      ]) {
        const result = await store.prepareIndependentItem({ id: uuidv4(), type: 'list', data: { entries: { pick: 'items', type: 'news', filter: [filter] } } });
        expect(result.violations.length).toBeGreaterThan(0);
        expect({ filter, located: result.violations.every(v => v.location.startsWith(location)) }).toEqual({ filter, located: true });
      }
    });

    test('checks selections in the data of pages and embedded items, naming the page or item', async () => {
      const [pageId, itemId] = [uuidv4(), uuidv4()];
      const req = {
        method: 'POST',
        params: {},
        body: {
          id: pageId,
          type: 'section',
          data: { teaser: { pick: 'pages', type: 'gallery' } },
          slots: { main: [{ id: itemId, type: 'list', data: { entries: { pick: 'items', type: 'blog' } } }] }
        }
      };
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };

      await pages.validatePage(req, res, jest.fn());

      expect(res.json.mock.calls[0][0].violations).toEqual([
        { id: pageId, location: '/data/teaser/type', message: 'undefined page type "gallery"' },
        { id: itemId, location: '/slots/main/0/data/entries/type', message: 'undefined item type "blog"' }
      ]);
    });
  });

  describe('items', () => {
    test('picks items of the type and of all types derived from it', async () => {
      const press = await addItem('news-press', { date: '2026-01-02' });
      const event = await addItem('news-event', { date: '2026-01-03' });
      const plain = await addItem('news', { date: '2026-01-01' });
      await addItem('text', { date: '2026-01-04' });

      const result = await resolver.resolve({ pick: 'items', type: 'news', order: [{ property: 'date' }] });

      expect(ids(result)).toEqual([plain.id, press.id, event.id]);
      expect(result.total).toBe(3);
    });

    test('picks items of a list of types, each with its derived types, in one ordering', async () => {
      const press = await addItem('news-press', { date: '2026-01-03' });
      const text = await addItem('text', { date: '2026-01-01' });
      const plain = await addItem('news', { date: '2026-01-02' });
      await addItem('list', { entries: { pick: 'items', type: 'text' } });

      const result = await resolver.resolve({ pick: 'items', type: ['news', 'text'], order: [{ property: 'date', direction: 'desc' }] });

      expect(ids(result)).toEqual([press.id, plain.id, text.id]);
      expect(result.total).toBe(3);
    });

    test('does not pick an embedded item of the same type', async () => {
      const independent = await addItem('news', {});
      await addPage({ id: uuidv4(), slots: { main: [{ id: uuidv4(), type: 'news', data: {} }] } });

      expect(ids((await resolver.resolve({ pick: 'items', type: 'news' })))).toEqual([independent.id]);
    });

    test('resolves to an empty list when nothing matches', async () => {
      await addItem('news', { category: 'sport' });

      expect(await resolver.resolve({ pick: 'items', type: 'news', filter: [{ property: 'category', equals: 'culture' }] })).toEqual({ total: 0, entries: [] });
    });

    test('filters by value, set and range, every filter must hold', async () => {
      const a = await addItem('news', { category: 'sport', date: '2026-03-01' });
      const b = await addItem('news', { category: 'culture', date: '2026-05-01' });
      await addItem('news', { category: 'politics', date: '2026-04-01' });
      await addItem('news', { category: 'sport', date: '2025-12-31' });

      const inSet = await resolver.resolve({ pick: 'items', type: 'news', filter: [{ property: 'category', in: ['sport', 'culture'] }, { property: 'date', from: '2026-01-01' }], order: [{ property: 'date' }] });
      const equals = await resolver.resolve({ pick: 'items', type: 'news', filter: [{ property: 'category', equals: 'culture' }] });
      const range = await resolver.resolve({ pick: 'items', type: 'news', filter: [{ property: 'date', from: '2026-03-01', to: '2026-04-30' }], order: [{ property: 'date' }] });

      expect(ids(inSet)).toEqual([a.id, b.id]);
      expect(ids(equals)).toEqual([b.id]);
      expect(range.entries.map(item => item.data.date)).toEqual(['2026-03-01', '2026-04-01']);
    });

    test('a filter on a list property holds if one of its values matches', async () => {
      const tagged = await addItem('news', { tags: ['sport', 'local'] });
      await addItem('news', { tags: ['culture'] });

      expect(ids((await resolver.resolve({ pick: 'items', type: 'news', filter: [{ property: 'tags', equals: 'local' }] })))).toEqual([tagged.id]);
    });

    test('orders by several properties, keeps items equal under the ordering in a stable order, then limits and offsets', async () => {
      const items = [
        await addItem('news', { category: 'b', rank: 1 }),
        await addItem('news', { category: 'a', rank: 2 }),
        await addItem('news', { category: 'a', rank: 1 }),
        await addItem('news', { category: 'a', rank: 2 }),
        await addItem('news', { category: 'c' })
      ];
      const sameRank = [items[1], items[3]].map(item => item.id).sort();

      const all = await resolver.resolve({ pick: 'items', type: 'news', order: [{ property: 'category' }, { property: 'rank', direction: 'desc' }] });
      const page = await resolver.resolve({ pick: 'items', type: 'news', order: [{ property: 'category' }, { property: 'rank', direction: 'desc' }], offset: 1, limit: 2 });

      expect(ids(all)).toEqual([...sameRank, items[2].id, items[0].id, items[4].id]);
      expect(ids(page)).toEqual([sameRank[1], items[2].id]);
      expect(page.total).toBe(5);
    });

    test('items without the ordering property come last in both directions', async () => {
      const without = await addItem('news', {});
      const early = await addItem('news', { date: '2026-01-01' });
      const late = await addItem('news', { date: '2026-02-01' });

      expect(ids((await resolver.resolve({ pick: 'items', type: 'news', order: [{ property: 'date', direction: 'desc' }] })))).toEqual([late.id, early.id, without.id]);
      expect(ids((await resolver.resolve({ pick: 'items', type: 'news', order: [{ property: 'date' }] })))).toEqual([early.id, late.id, without.id]);
    });

    test('a new item is picked and a removed item is gone at the next resolution', async () => {
      const selection = { pick: 'items', type: 'news', order: [{ property: 'date', direction: 'desc' }], limit: 1 };
      const older = await addItem('news', { date: '2026-01-01' });
      expect(ids((await resolver.resolve(selection)))).toEqual([older.id]);

      const newer = await addItem('news', { date: '2026-02-01' });
      expect(ids((await resolver.resolve(selection)))).toEqual([newer.id]);

      await store.removeIndependentItem(newer.id);
      expect(ids((await resolver.resolve(selection)))).toEqual([older.id]);
    });
  });

  describe('pages', () => {
    let root;
    let sectionA;
    let sectionB;

    beforeEach(async () => {
      root = await addPage({ id: uuidv4(), isRoot: true, slug: '' });
      sectionA = await addPage({ id: uuidv4(), parent: root.id, slug: 'a', type: 'section' });
      sectionB = await addPage({ id: uuidv4(), parent: root.id, slug: 'b', type: 'section' });
    });

    const article = async (parent, slug, date, type = 'article') => addPage({
      id: uuidv4(), parent: parent.id, slug, type, data: { date }, metadata: { title: slug }, slots: { main: [{ id: uuidv4(), type: 'text' }] }
    });

    test('picks the three most recent articles, including derived page types, each with its path and without slots', async () => {
      await article(sectionA, 'one', '2026-01-01');
      const two = await article(sectionA, 'two', '2026-02-01', 'report');
      const three = await article(sectionB, 'three', '2026-03-01');
      const deep = await article(three, 'four', '2026-04-01');

      const result = await resolver.resolve({ pick: 'pages', type: 'article', order: [{ property: 'date', direction: 'desc' }], limit: 3 });

      expect(result.total).toBe(4);
      expect(result.entries).toEqual([
        { id: deep.id, type: 'article', data: { date: '2026-04-01' }, metadata: { title: 'four' }, path: '/b/three/four' },
        { id: three.id, type: 'article', data: { date: '2026-03-01' }, metadata: { title: 'three' }, path: '/b/three' },
        { id: two.id, type: 'report', data: { date: '2026-02-01' }, metadata: { title: 'two' }, path: '/a/two' }
      ]);
    });

    test('limits pages to the pages below one section', async () => {
      const one = await article(sectionA, 'one', '2026-01-01');
      await article(sectionB, 'two', '2026-02-01');

      expect(ids((await resolver.resolve({ pick: 'pages', type: 'article', below: sectionA.id })))).toEqual([one.id]);
    });

    test('resolved without a holder, a page that holds a selection it satisfies is picked like any other, without its slots', async () => {
      const teaser = { pick: 'pages', type: 'section', below: root.id };
      const holder = await addPage({ id: uuidv4(), parent: root.id, slug: 'c', type: 'section', data: { teaser }, slots: { main: [{ id: uuidv4(), type: 'text' }] } });

      const result = await resolver.resolve(teaser);

      expect(result.entries.find(page => page.id === holder.id)).toEqual({ id: holder.id, type: 'section', data: { teaser }, metadata: {}, path: '/c' });

      expect(result.entries.map(page => page.path).sort()).toEqual(['/a', '/b', '/c']);
      expect(result.entries.every(page => page.slots === undefined)).toBe(true);
    });

    test('listed pages of any type, in the listed order; in a page, not the page itself, and regardless of locale', async () => {
      const de = await addPage({ id: uuidv4(), parent: root.id, slug: 'de', locale: 'de-DE' });
      const en = await addPage({ id: uuidv4(), parent: root.id, slug: 'en', locale: 'en-US' });
      const german = await article(de, 'one', '2026-01-01');
      const english = await article(en, 'two', '2026-02-01');
      const selection = { pick: 'pages', ids: [german.id, sectionB.id, english.id, uuidv4()] };

      expect(ids(await resolver.resolve(selection))).toEqual([german.id, sectionB.id, english.id]);
      expect(ids(await resolver.resolve(selection, { id: english.id, locale: 'en-US' }))).toEqual([german.id, sectionB.id]);
      expect(ids(await resolver.resolve({ pick: 'pages', type: 'article' }, { id: sectionB.id, locale: 'en-US' }))).toEqual([english.id]);
    });

    test('a redirect page is not picked by type, but listed when named by id, with its own path', async () => {
      const careers = await addPage({ id: uuidv4(), parent: root.id, slug: 'careers', redirect: { firstChild: true } });

      expect(ids(await resolver.resolve({ pick: 'pages', type: 'default' }))).toEqual([root.id]);
      expect((await resolver.resolve({ pick: 'pages', ids: [careers.id] })).entries).toEqual([
        { id: careers.id, type: 'default', data: {}, metadata: {}, path: '/careers' }
      ]);
    });

    test('a page without type counts as type default; the root page has the path /', async () => {
      expect((await resolver.resolve({ pick: 'pages', type: 'default' })).entries).toEqual([
        { id: root.id, type: 'default', data: {}, metadata: {}, path: '/' }
      ]);
    });
  });

  describe('comparison', () => {
    test('orders numbers numerically, strings by code point, false before true, missing values last', async () => {
      expect(compareValues(2, 10)).toBeLessThan(0);
      expect(compareValues('2026-02-01', '2026-10-01')).toBeLessThan(0);
      expect(compareValues(false, true)).toBeLessThan(0);
      expect(compareValues(undefined, 1)).toBeGreaterThan(0);
      expect(compareValues(1, 'a')).toBeLessThan(0);
    });

    test('a filter value given as text matches a stored number or boolean', async () => {
      const candidates = [{ id: '1', data: { rank: 3, top: true } }, { id: '2', data: { rank: 12, top: false } }];

      expect(ids(applySelection({ filter: [{ property: 'rank', equals: '12' }] }, candidates))).toEqual(['2']);
      expect(ids(applySelection({ filter: [{ property: 'top', equals: 'true' }] }, candidates))).toEqual(['1']);
      expect(ids(applySelection({ filter: [{ property: 'rank', from: '4' }] }, candidates))).toEqual(['2']);
    });
  });

  describe('relative bounds', () => {
    const at = (iso) => new Date(iso);
    const bounds = (filter, now, timeZone = 'UTC') => resolveRelativeBounds({ pick: 'items', type: 'news', filter: [filter] }, now, timeZone).filter[0];

    test('from today, and days before and after, in the time zone given', () => {
      const now = at('2027-03-11T12:00:00Z');
      expect(bounds({ property: 'date', from: { today: 0 } }, now)).toEqual({ property: 'date', from: '2027-03-11' });
      expect(bounds({ property: 'date', from: { today: -30 } }, now)).toEqual({ property: 'date', from: '2027-02-09' });
      expect(bounds({ property: 'date', from: { today: 1 }, to: { today: 21 } }, now)).toEqual({ property: 'date', from: '2027-03-12', to: '2027-04-01~' });
    });

    test('across the end of a month and of a year', () => {
      expect(bounds({ property: 'date', from: { today: 1 } }, at('2027-02-28T08:00:00Z'))).toEqual({ property: 'date', from: '2027-03-01' });
      expect(bounds({ property: 'date', to: { today: -1 } }, at('2027-01-01T08:00:00Z'))).toEqual({ property: 'date', to: '2026-12-31~' });
      expect(bounds({ property: 'date', from: { today: 1 } }, at('2028-02-28T08:00:00Z'))).toEqual({ property: 'date', from: '2028-02-29' });
    });

    test('today is the date in the time zone of the server', () => {
      const now = at('2027-03-11T23:30:00Z');
      expect(bounds({ property: 'date', from: { today: 0 } }, now, 'Europe/Berlin')).toEqual({ property: 'date', from: '2027-03-12' });
      expect(bounds({ property: 'date', from: { today: 0 } }, now, 'UTC')).toEqual({ property: 'date', from: '2027-03-11' });
      expect(bounds({ property: 'date', from: { today: 0 } }, at('2027-03-12T03:00:00Z'), 'America/New_York')).toEqual({ property: 'date', from: '2027-03-11' });
    });

    test('a resolved upper bound includes every date-time of its day, and no later day', () => {
      const { to } = bounds({ property: 'date', to: { today: 0 } }, at('2027-03-12T10:00:00Z'));
      for (const value of ['2027-03-12', '2027-03-12T00:00:00Z', '2027-03-12T18:00:00+01:00', '2027-03-12T23:59:59.999-12:00']) {
        expect({ value, included: compareValues(value, to) <= 0 }).toEqual({ value, included: true });
      }
      for (const value of ['2027-03-13', '2027-03-13T00:00:00Z']) {
        expect({ value, included: compareValues(value, to) <= 0 }).toEqual({ value, included: false });
      }
    });

    test('returns a copy and leaves fixed bounds and selections without relative bounds as they are', () => {
      const selection = { pick: 'items', type: 'news', filter: [{ property: 'date', from: { today: 0 }, to: '2027-12-31' }, { property: 'category', equals: 'sport' }] };
      const resolved = resolveRelativeBounds(selection, at('2027-03-11T12:00:00Z'), 'UTC');

      expect(resolved.filter).toEqual([{ property: 'date', from: '2027-03-11', to: '2027-12-31' }, { property: 'category', equals: 'sport' }]);
      expect(selection.filter[0].from).toEqual({ today: 0 });
      const fixed = { pick: 'items', type: 'news', filter: [{ property: 'date', from: '2027-01-01' }] };
      expect(resolveRelativeBounds(fixed, at('2027-03-11T12:00:00Z'), 'UTC')).toBe(fixed);
      const plain = { pick: 'items', type: 'news' };
      expect(resolveRelativeBounds(plain, at('2027-03-11T12:00:00Z'), 'UTC')).toBe(plain);
    });

    test('the resolver takes the day from its clock and time zone at each resolution, and keeps the stored selection', async () => {
      let now = at('2027-03-11T23:30:00Z');
      const dated = new SelectionResolver(registry, store, pages, { clock: () => now, timeZone: () => 'Europe/Berlin' });
      await addItem('news', { date: '2027-03-11' });
      const today = await addItem('news', { date: '2027-03-12' });
      const tomorrow = await addItem('news', { date: '2027-03-13' });
      const selection = { pick: 'items', type: 'news', filter: [{ property: 'date', from: { today: 0 } }], order: [{ property: 'date' }] };

      expect(await dated.resolve(selection).then(ids)).toEqual([today.id, tomorrow.id]);
      now = at('2027-03-12T23:30:00Z');
      expect(await dated.resolve(selection)).toEqual(expect.objectContaining({ total: 1 }));
      expect(selection.filter[0].from).toEqual({ today: 0 });
    });

    test('a resolved bound picks dates and date-times of the day and leaves out numbers', () => {
      const { from, to } = bounds({ property: 'date', from: { today: 0 }, to: { today: 0 } }, at('2027-03-12T10:00:00Z'));
      const candidates = [
        { id: 'yesterday', data: { date: '2027-03-11T23:00:00+01:00' } },
        { id: 'day', data: { date: '2027-03-12' } },
        { id: 'evening', data: { date: '2027-03-12T20:00:00+01:00' } },
        { id: 'tomorrow', data: { date: '2027-03-13' } },
        { id: 'number', data: { date: 20270312 } }
      ];
      expect(ids(applySelection({ filter: [{ property: 'date', from, to }] }, candidates))).toEqual(['day', 'evening']);
    });
  });

  describe('kinds of plain value', () => {
    test('are read from the schemas of a type, nested properties included', async () => {
      const schemas = [
        { properties: { date: { type: 'string' }, rank: { type: 'integer' }, top: { type: 'boolean' }, author: { type: 'object', properties: { name: { type: 'string' } } } } },
        { properties: { score: { type: 'number' }, tags: { type: 'array' }, any: {}, either: { type: ['string', 'null'] } } }
      ];

      expect(['date', 'rank', 'top', 'author.name', 'score'].map(property => plainKindOf(schemas, property)))
        .toEqual(['string', 'number', 'boolean', 'string', 'number']);
      expect(['tags', 'any', 'either', 'author', 'missing', 'date.x'].map(property => plainKindOf(schemas, property)))
        .toEqual([null, null, null, null, null, null]);
    });

    test('are null where two schemas of a type declare different kinds', async () => {
      expect(plainKindOf([{ properties: { rank: { type: 'integer' } } }, { properties: { rank: { type: 'string' } } }], 'rank')).toBeNull();
    });

    test('are passed to the repository for the properties that every picked type declares the same', async () => {
      const selectItems = jest.spyOn(store.repository, 'selectItems');
      const selectPages = jest.spyOn(store.repository, 'selectPages');

      await resolver.resolve({ pick: 'items', type: 'news', filter: [{ property: 'category', equals: 'x' }, { property: 'tags', equals: 'y' }], order: [{ property: 'rank' }] });
      await resolver.resolve({ pick: 'items', type: 'text', order: [{ property: 'date' }] });
      await resolver.resolve({ pick: 'pages', type: 'article', order: [{ property: 'date' }] });
      await resolver.resolve({ pick: 'pages', type: 'default', order: [{ property: 'date' }] });

      expect(selectItems.mock.calls.map(call => call[2])).toEqual([{ category: 'string', rank: 'number' }, {}]);
      expect(selectPages.mock.calls.map(call => call[2])).toEqual([{ date: 'string' }, {}]);
    });
  });
});
