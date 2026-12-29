/**
 * Tests every content repository must pass. Each implementation runs them with a factory:
 *
 *   describeRepository('MemoryRepository', () => new MemoryRepository());
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { REDIRECT_PAGE_TYPE } from '../../../../src/services/storage/content-repository.js';

const item = (type, data = {}, extra = {}) => ({ id: uuidv4(), type, data, ...extra });
const plan = (slots = {}, embedded = []) => ({ slots, embedded });

export function describeRepository(name, create, destroy = async () => {}) {
  describe(`${name} (repository contract)`, () => {
    let repository;

    beforeEach(async () => {
      repository = await create();
    });

    afterEach(async () => {
      await destroy(repository);
    });

    const putItem = async (record, slots = {}, embedded = []) => {
      await repository.replaceIndependentItem({ item: record, slots, embedded });
      return record;
    };

    describe('pages', () => {
      test('stores, reads, lists and removes a page document without its slots', async () => {
        const page = { id: uuidv4(), isRoot: true, slug: '', name: 'Home', data: { description: 'x' }, slots: { main: [] } };

        await repository.replacePage(page, null);

        const { slots, ...document } = page;
        expect(slots).toBeDefined();
        expect(await repository.getPage(page.id)).toEqual(document);
        expect(await repository.hasPage(page.id)).toBe(true);
        expect(await repository.listPages()).toEqual([document]);
        expect(await repository.removePage(page.id)).toBe(true);
        expect(await repository.getPage(page.id)).toBeNull();
        expect(await repository.removePage(page.id)).toBe(false);
      });

      test('returns copies, so that changing a returned page changes nothing stored', async () => {
        const page = { id: uuidv4(), name: 'Before' };
        await repository.replacePage(page, null);

        page.name = 'Changed by the caller';
        (await repository.getPage(page.id)).name = 'Changed after reading';

        expect((await repository.getPage(page.id)).name).toBe('Before');
      });

      test('keeps the order of first storage when a page is replaced', async () => {
        const [a, b] = [{ id: uuidv4(), name: 'a' }, { id: uuidv4(), name: 'b' }];
        await repository.replacePage(a, null);
        await repository.replacePage(b, null);
        await repository.replacePage({ ...a, name: 'a2' }, null);

        expect((await repository.listPages()).map(page => page.name)).toEqual(['a2', 'b']);
      });

      test('finds the root page, child pages and a page by its path', async () => {
        const root = { id: uuidv4(), isRoot: true, slug: '' };
        const en = { id: uuidv4(), parent: root.id, slug: 'en' };
        const news = { id: uuidv4(), parent: en.id, slug: 'news' };
        const other = { id: uuidv4(), parent: root.id, slug: 'news' };
        for (const page of [root, en, news, other]) {
          await repository.replacePage(page, null);
        }

        expect(await repository.rootPage()).toEqual(root);
        expect((await repository.childrenOf(root.id)).map(page => page.id).sort()).toEqual([en.id, other.id].sort());
        expect(await repository.resolvePath([])).toEqual(root);
        expect(await repository.resolvePath(['en', 'news'])).toEqual(news);
        expect(await repository.resolvePath(['news'])).toEqual(other);
        expect(await repository.resolvePath(['en', 'missing'])).toBeNull();
      });

      test('finds the nearest page above a path', async () => {
        const root = { id: uuidv4(), isRoot: true, slug: '' };
        const en = { id: uuidv4(), parent: root.id, slug: 'en', locale: 'en-US' };
        const news = { id: uuidv4(), parent: en.id, slug: 'news' };
        for (const page of [root, en, news]) {
          await repository.replacePage(page, null);
        }

        expect(await repository.resolveNearest(['en', 'news'])).toEqual({ page: news, complete: true, matched: 2 });
        expect(await repository.resolveNearest([])).toEqual({ page: root, complete: true, matched: 0 });
        expect(await repository.resolveNearest(['en', 'missing', 'deeper'])).toEqual({ page: en, complete: false, matched: 1 });
        expect(await repository.resolveNearest(['missing'])).toEqual({ page: root, complete: false, matched: 0 });
      });

      test('resolves nothing without a root page', async () => {
        await repository.replacePage({ id: uuidv4(), slug: 'loose' }, null);

        expect(await repository.rootPage()).toBeNull();
        expect(await repository.resolvePath([])).toBeNull();
        expect(await repository.resolvePath(['loose'])).toBeNull();
        expect(await repository.resolveNearest(['loose'])).toEqual({ page: null, complete: false, matched: 0 });
      });
    });

    describe('item trees', () => {
      test('stores a page with its embedded items and replaces the tree on the next write', async () => {
        const page = { id: uuidv4() };
        const [a, b, c] = [item('text', { text: 'a' }), item('text', { text: 'b' }), item('text', { text: 'c' })];
        const holder = { kind: 'page', id: page.id };
        await repository.replacePage(page, plan({ main: [{ item: a.id }, { item: b.id }] }, [
          { item: a, slots: {}, holder },
          { item: b, slots: { inner: [{ item: c.id }] }, holder },
          { item: c, slots: {}, holder: { kind: 'item', id: b.id } }
        ]));

        expect(await repository.slotsOf('page', page.id)).toEqual({ main: [{ item: a.id }, { item: b.id }] });
        expect(await repository.slotsOf('item', b.id)).toEqual({ inner: [{ item: c.id }] });
        expect(await repository.holderOf(c.id)).toEqual({ kind: 'item', id: b.id });
        expect(await repository.getItem(c.id)).toEqual(c);

        await repository.replacePage(page, plan({ main: [{ item: a.id }] }, [{ item: a, slots: {}, holder }]));

        expect(await repository.getItem(b.id)).toBeNull();
        expect(await repository.getItem(c.id)).toBeNull();
        expect(await repository.slotsOf('item', b.id)).toEqual({});
        expect(await repository.slotsOf('page', page.id)).toEqual({ main: [{ item: a.id }] });
      });

      test('keeps the item tree when a page is replaced without a plan', async () => {
        const page = { id: uuidv4(), name: 'first' };
        const a = item('text');
        await repository.replacePage(page, plan({ main: [{ item: a.id }] }, [{ item: a, slots: {}, holder: { kind: 'page', id: page.id } }]));

        await repository.replacePage({ ...page, name: 'second' }, null);

        expect(await repository.getItem(a.id)).toEqual(a);
        expect(await repository.slotsOf('page', page.id)).toEqual({ main: [{ item: a.id }] });
      });

      test('keeps an empty slot', async () => {
        const page = { id: uuidv4() };
        await repository.replacePage(page, plan({ main: [] }));

        expect(await repository.slotsOf('page', page.id)).toEqual({ main: [] });
      });

      test('removes the embedded items with the page, at any depth', async () => {
        const page = { id: uuidv4() };
        const [a, b] = [item('columns'), item('text')];
        await repository.replacePage(page, plan({ main: [{ item: a.id }] }, [
          { item: a, slots: { left: [{ item: b.id }] }, holder: { kind: 'page', id: page.id } },
          { item: b, slots: {}, holder: { kind: 'item', id: a.id } }
        ]));

        await repository.removePage(page.id);

        expect(await repository.listItems()).toEqual([]);
        expect(await repository.slotsOf('page', page.id)).toEqual({});
      });
    });

    describe('independent items', () => {
      test('stores, replaces, lists and removes an independent item', async () => {
        const a = await putItem(item('news', { title: 'first' }));
        await putItem({ ...a, data: { title: 'second' } });

        expect(await repository.getItem(a.id)).toEqual({ ...a, data: { title: 'second' } });
        expect(await repository.holderOf(a.id)).toBeNull();
        expect(await repository.listItems({ independentOnly: true })).toEqual([{ ...a, data: { title: 'second' } }]);
        expect(await repository.removeIndependentItem(a.id)).toEqual({ removed: true });
        expect(await repository.getItem(a.id)).toBeNull();
        expect(await repository.removeIndependentItem(a.id)).toEqual({ removed: false });
      });

      test('lists embedded items only when asked for all items', async () => {
        const independent = await putItem(item('news'));
        const page = { id: uuidv4() };
        const embedded = item('text');
        await repository.replacePage(page, plan({ main: [{ item: embedded.id }] }, [{ item: embedded, slots: {}, holder: { kind: 'page', id: page.id } }]));

        expect((await repository.listItems()).map(record => record.id)).toEqual([independent.id, embedded.id]);
        expect((await repository.listItems({ independentOnly: true })).map(record => record.id)).toEqual([independent.id]);
      });

      test('refuses to remove an embedded item and names its holder', async () => {
        const page = { id: uuidv4() };
        const embedded = item('text');
        await repository.replacePage(page, plan({ main: [{ item: embedded.id }] }, [{ item: embedded, slots: {}, holder: { kind: 'page', id: page.id } }]));

        expect(await repository.removeIndependentItem(embedded.id)).toEqual({ removed: false, conflict: { holder: { kind: 'page', id: page.id } } });
        expect(await repository.getItem(embedded.id)).toEqual(embedded);
      });

      test('removes every reference to a removed item and keeps the other entries in order', async () => {
        const [a, b] = [await putItem(item('news')), await putItem(item('news'))];
        const page = { id: uuidv4() };
        const embedded = item('text');
        const holder = { kind: 'page', id: page.id };
        await repository.replacePage(page, plan({ main: [{ ref: a.id }, { item: embedded.id }, { ref: b.id }], aside: [{ ref: a.id }] }, [
          { item: embedded, slots: {}, holder }
        ]));
        const list = await putItem(item('list'), { entries: [{ ref: a.id }] });

        await repository.removeIndependentItem(a.id);

        expect(await repository.slotsOf('page', page.id)).toEqual({ main: [{ item: embedded.id }, { ref: b.id }], aside: [] });
        expect(await repository.slotsOf('item', list.id)).toEqual({ entries: [] });
      });

      test('removes the embedded items of a removed independent item', async () => {
        const [outer, inner] = [item('columns'), item('text')];
        await putItem(outer, { left: [{ item: inner.id }] }, [{ item: inner, slots: {}, holder: { kind: 'item', id: outer.id } }]);

        await repository.removeIndependentItem(outer.id);

        expect(await repository.getItem(inner.id)).toBeNull();
      });
    });

    describe('publication status', () => {
      const first = { publishedAt: '2026-12-20T10:00:00.000Z', fingerprint: 'sha256:aa' };
      const second = { publishedAt: '2026-12-20T11:00:00.000Z', fingerprint: 'sha256:bb' };

      test('lists pages and independent items with their last publication, in the order first stored', async () => {
        const [root, child] = [{ id: uuidv4(), isRoot: true }, { id: uuidv4() }];
        const [news, inner] = [item('news'), item('text')];
        await repository.replacePage(root, null, first);
        await repository.replacePage(child, plan({ main: [{ item: inner.id }] }, [{ item: inner, slots: {}, holder: { kind: 'page', id: child.id } }]), first);
        await repository.replaceIndependentItem({ item: news, slots: {}, embedded: [] }, first);
        await repository.replacePage(root, null, second);

        expect(await repository.listPublications()).toEqual({
          pages: [{ id: root.id, ...second }, { id: child.id, ...first }],
          items: [{ id: news.id, ...first }]
        });
      });

      test('content stored without a publication is listed without time and fingerprint', async () => {
        const page = { id: uuidv4() };
        await repository.replacePage(page, null);

        expect((await repository.listPublications()).pages).toEqual([{ id: page.id, publishedAt: null, fingerprint: null }]);
      });

      test('a removed page or item leaves the status; clear empties it', async () => {
        const [page, news, other] = [{ id: uuidv4() }, item('news'), item('news')];
        await repository.replacePage(page, null, first);
        await repository.replaceIndependentItem({ item: news, slots: {}, embedded: [] }, first);
        await repository.replaceIndependentItem({ item: other, slots: {}, embedded: [] }, first);

        await repository.removePage(page.id);
        await repository.removeIndependentItem(news.id);
        expect(await repository.listPublications()).toEqual({ pages: [], items: [{ id: other.id, ...first }] });

        await repository.clear();
        expect(await repository.listPublications()).toEqual({ pages: [], items: [] });
      });

      test('a page stored again without a publication drops the earlier one', async () => {
        const page = { id: uuidv4() };
        await repository.replacePage(page, null, first);
        await repository.replacePage(page, null);

        expect((await repository.listPublications()).pages[0]).toEqual({ id: page.id, publishedAt: null, fingerprint: null });
      });
    });

    describe('shared documents', () => {
      test('stores documents per name and locale, the one without locale apart', async () => {
        expect(await repository.putShared('labels', null, { more: 'more' })).toBe(true);
        expect(await repository.putShared('labels', 'de-DE', { more: 'mehr' })).toBe(true);
        expect(await repository.putShared('footer', null, { links: [] })).toBe(true);

        expect(await repository.getShared('labels', null)).toEqual({ more: 'more' });
        expect(await repository.getShared('labels', 'de-DE')).toEqual({ more: 'mehr' });
        expect(await repository.getShared('labels', 'en-US')).toBeNull();
        expect(await repository.getShared('missing', null)).toBeNull();
        expect(await repository.listShared()).toEqual([{ name: 'footer' }, { name: 'labels' }, { name: 'labels', locale: 'de-DE' }]);
      });

      test('replaces a document, and removes one without touching the others', async () => {
        await repository.putShared('labels', null, { more: 'more' });
        await repository.putShared('labels', 'de-DE', { more: 'mehr' });

        expect(await repository.putShared('labels', 'de-DE', { more: 'weiter' })).toBe(false);
        expect(await repository.getShared('labels', 'de-DE')).toEqual({ more: 'weiter' });
        expect(await repository.removeShared('labels', 'de-DE')).toBe(true);
        expect(await repository.removeShared('labels', 'de-DE')).toBe(false);
        expect(await repository.getShared('labels', null)).toEqual({ more: 'more' });
      });

      test('a document read cannot change the stored one', async () => {
        await repository.putShared('labels', null, { nested: { more: 'more' } });

        (await repository.getShared('labels', null)).nested.more = 'changed';

        expect(await repository.getShared('labels', null)).toEqual({ nested: { more: 'more' } });
      });
    });

    describe('selections', () => {
      const news = async (data, type = 'news') => putItem(item(type, data));
      const ids = result => result.entries.map(entry => entry.id);

      test('picks independent items of the given types only', async () => {
        const plain = await news({ date: '2026-01-01' });
        const press = await news({ date: '2026-01-02' }, 'news-press');
        await news({ date: '2026-01-03' }, 'text');
        const page = { id: uuidv4() };
        const embedded = item('news');
        await repository.replacePage(page, plan({ main: [{ item: embedded.id }] }, [{ item: embedded, slots: {}, holder: { kind: 'page', id: page.id } }]));

        const result = await repository.selectItems({ pick: 'items', type: 'news', order: [{ property: 'date' }] }, ['news', 'news-press']);

        expect(result).toEqual({ total: 2, entries: [plain, press] });
      });

      test('filters by a value, a set and a range, also on a list property', async () => {
        const a = await news({ category: 'sport', date: '2026-03-01', tags: ['local', 'top'] });
        const b = await news({ category: 'culture', date: '2026-05-01', tags: ['culture'] });
        const c = await news({ category: 'politics', date: '2026-04-01' });
        await news({ category: 'sport', date: '2025-12-31' });
        const select = async filter => ids(await repository.selectItems({ pick: 'items', type: 'news', filter, order: [{ property: 'date' }] }, ['news']));

        expect(await select([{ property: 'category', equals: 'culture' }])).toEqual([b.id]);
        expect(await select([{ property: 'category', in: ['sport', 'culture'] }, { property: 'date', from: '2026-01-01' }])).toEqual([a.id, b.id]);
        expect(await select([{ property: 'date', from: '2026-03-01', to: '2026-04-30' }])).toEqual([a.id, c.id]);
        expect(await select([{ property: 'tags', equals: 'top' }])).toEqual([a.id]);
        expect(await select([{ property: 'tags', in: ['culture', 'top'] }])).toEqual([a.id, b.id]);
        expect(await select([{ property: 'missing', equals: 'x' }])).toEqual([]);
      });

      test('matches a value given as text with a stored number or boolean', async () => {
        const one = await news({ rank: 3, top: true });
        const two = await news({ rank: 12, top: false });
        await news({ rank: '12' });
        const select = async filter => ids(await repository.selectItems({ pick: 'items', type: 'news', filter }, ['news'])).sort();

        expect(await select([{ property: 'rank', equals: 12 }])).toEqual([two.id]);
        expect(await select([{ property: 'top', equals: 'true' }])).toEqual([one.id]);
        expect(await select([{ property: 'top', equals: false }])).toEqual([two.id]);
        expect(await select([{ property: 'rank', from: '4' }]).then(found => found.includes(two.id) && !found.includes(one.id))).toBe(true);
        expect(await select([{ property: 'rank', from: 4, to: 20 }])).toEqual([two.id]);
      });

      test('a range resolved from a day (YYYY-MM-DD to YYYY-MM-DD~) holds dates and date-times of the day and no numbers', async () => {
        await news({ date: '2027-03-11T23:00:00+01:00' });
        const day = await news({ date: '2027-03-12' });
        const evening = await news({ date: '2027-03-12T20:00:00+01:00' });
        const later = await news({ date: '2027-03-13' });
        await news({ date: 20270312 });
        const select = async (filter, kinds) => ids(await repository.selectItems({ pick: 'items', type: 'news', filter, order: [{ property: 'date' }] }, ['news'], kinds));

        for (const kinds of [undefined, { date: 'string' }]) {
          expect(await select([{ property: 'date', from: '2027-03-12', to: '2027-03-12~' }], kinds)).toEqual([day.id, evening.id]);
          expect(await select([{ property: 'date', from: '2027-03-12' }], kinds)).toEqual([day.id, evening.id, later.id]);
        }
      });

      test('filters on a nested property', async () => {
        const a = await news({ author: { name: 'Ada' } });
        await news({ author: { name: 'Bob' } });

        expect(ids(await repository.selectItems({ pick: 'items', type: 'news', filter: [{ property: 'author.name', equals: 'Ada' }] }, ['news']))).toEqual([a.id]);
      });

      test('orders by several properties with missing values last in both directions, ties by id, then pages', async () => {
        const items = [
          await news({ category: 'b', rank: 1 }),
          await news({ category: 'a', rank: 2 }),
          await news({ category: 'a', rank: 1 }),
          await news({ category: 'a', rank: 2 }),
          await news({ rank: 5 })
        ];
        const sameRank = [items[1], items[3]].map(entry => entry.id).sort();
        const order = [{ property: 'category' }, { property: 'rank', direction: 'desc' }];

        const all = await repository.selectItems({ pick: 'items', type: 'news', order }, ['news']);
        const paged = await repository.selectItems({ pick: 'items', type: 'news', order, offset: 1, limit: 2 }, ['news']);
        const byRankDesc = await repository.selectItems({ pick: 'items', type: 'news', order: [{ property: 'category', direction: 'desc' }] }, ['news']);

        expect(ids(all)).toEqual([...sameRank, items[2].id, items[0].id, items[4].id]);
        expect(paged).toEqual({ total: 5, entries: [all.entries[1], all.entries[2]] });
        expect(ids(byRankDesc).at(-1)).toBe(items[4].id);
        expect(ids(byRankDesc)[0]).toBe(items[0].id);
      });

      test('orders numbers before text and text before booleans, reversed when descending', async () => {
        const values = [true, 'b', 2, 'a', 10, false];
        const entries = [];
        for (const value of values) {
          entries.push(await news({ value }));
        }
        const byValue = value => entries[values.indexOf(value)].id;

        const ascending = await repository.selectItems({ pick: 'items', type: 'news', order: [{ property: 'value' }] }, ['news']);
        const descending = await repository.selectItems({ pick: 'items', type: 'news', order: [{ property: 'value', direction: 'desc' }] }, ['news']);

        expect(ids(ascending)).toEqual([2, 10, 'a', 'b', false, true].map(byValue));
        expect(ids(descending)).toEqual([true, false, 'b', 'a', 10, 2].map(byValue));
      });

      test('gives the same result with the kinds of plain value as without them', async () => {
        const kinds = { date: 'string', rank: 'number', top: 'boolean', 'author.name': 'string' };
        const rows = [
          { date: '2026-03-01', rank: 3, top: true, author: { name: 'Ada' } },
          { date: '2026-01-15', rank: 12, top: false, author: { name: 'Bob' } },
          { date: '2026-03-01', rank: 1.5 },
          { rank: 7, top: true },
          { date: '2025-12-31', top: false, author: {} },
          {}
        ];
        for (const data of rows) {
          await news(data, 'news');
          await news(data, 'news-press');
        }
        const selections = [
          { order: [{ property: 'date', direction: 'desc' }, { property: 'rank' }] },
          { order: [{ property: 'date' }], offset: 2, limit: 5 },
          { order: [{ property: 'top', direction: 'desc' }, { property: 'author.name' }] },
          { filter: [{ property: 'date', from: '2026-01-01', to: '2026-03-01' }], order: [{ property: 'rank', direction: 'desc' }] },
          { filter: [{ property: 'rank', from: '3' }, { property: 'top', equals: 'true' }] },
          { filter: [{ property: 'rank', in: [3, '12', 'x', true] }] },
          { filter: [{ property: 'rank', equals: 'three' }] },
          { filter: [{ property: 'rank', to: 'z' }] },
          { filter: [{ property: 'date', equals: 20260301 }] },
          { filter: [{ property: 'top', equals: 1 }] },
          { filter: [{ property: 'top', from: false, to: 'false' }] },
          { filter: [{ property: 'author.name', in: ['Ada', 'Bob'] }], order: [{ property: 'author.name', direction: 'desc' }] }
        ];
        for (const selection of selections) {
          const full = { pick: 'items', type: 'news', ...selection };
          const plain = await repository.selectItems(full, ['news', 'news-press'], kinds);
          const general = await repository.selectItems(full, ['news', 'news-press']);
          expect({ selection, ids: ids(plain), total: plain.total }).toEqual({ selection, ids: ids(general), total: general.total });
        }
      });

      test('picks pages of the given types, a page without type being of type default, and below a page', async () => {
        const root = { id: uuidv4(), isRoot: true, slug: '' };
        const a = { id: uuidv4(), parent: root.id, slug: 'a', type: 'section' };
        const b = { id: uuidv4(), parent: root.id, slug: 'b', type: 'section' };
        const one = { id: uuidv4(), parent: a.id, slug: 'one', type: 'article', data: { date: '2026-01-01' } };
        const two = { id: uuidv4(), parent: b.id, slug: 'two', type: 'report', data: { date: '2026-02-01' } };
        const deep = { id: uuidv4(), parent: one.id, slug: 'deep', type: 'article', data: { date: '2026-03-01' } };
        for (const page of [root, a, b, one, two, deep]) {
          await repository.replacePage(page, null);
        }
        const order = [{ property: 'date', direction: 'desc' }];

        expect(ids(await repository.selectPages({ pick: 'pages', type: 'article', order }, ['article', 'report']))).toEqual([deep.id, two.id, one.id]);
        expect(ids(await repository.selectPages({ pick: 'pages', type: 'article', order, below: a.id }, ['article', 'report']))).toEqual([deep.id, one.id]);
        expect(ids(await repository.selectPages({ pick: 'pages', type: 'default' }, ['default']))).toEqual([root.id]);
        expect(await repository.selectPages({ pick: 'pages', type: 'article', below: uuidv4() }, ['article'])).toEqual({ total: 0, entries: [] });
      });

      test('picks a redirect page only under REDIRECT_PAGE_TYPE, also when it names no type', async () => {
        const root = { id: uuidv4(), isRoot: true, slug: '' };
        const careers = { id: uuidv4(), parent: root.id, slug: 'careers', redirect: { firstChild: true } };
        for (const page of [root, careers]) {
          await repository.replacePage(page, null);
        }

        expect(ids(await repository.selectPages({ pick: 'pages', type: 'default' }, ['default']))).toEqual([root.id]);
        expect(ids(await repository.selectPages({ pick: 'pages', ids: [careers.id, root.id] }, ['default', REDIRECT_PAGE_TYPE])))
          .toEqual([careers.id, root.id]);
      });

      test('leaves out the page to exclude and keeps to an effective locale, before counting and limiting', async () => {
        const root = { id: uuidv4(), isRoot: true, slug: '' };
        const de = { id: uuidv4(), parent: root.id, slug: 'de', locale: 'de-DE' };
        const en = { id: uuidv4(), parent: root.id, slug: 'en', locale: 'en-US' };
        const deOne = { id: uuidv4(), parent: de.id, slug: 'one', type: 'article', data: { date: '2026-01-01' } };
        const deTwo = { id: uuidv4(), parent: deOne.id, slug: 'two', type: 'article', data: { date: '2026-02-01' } };
        const deOwn = { id: uuidv4(), parent: de.id, slug: 'own', type: 'article', locale: 'de-DE', data: { date: '2026-03-01' } };
        const enOne = { id: uuidv4(), parent: en.id, slug: 'one', type: 'article', data: { date: '2026-04-01' } };
        const enInDe = { id: uuidv4(), parent: de.id, slug: 'english', locale: 'en-US' };
        const enDeep = { id: uuidv4(), parent: enInDe.id, slug: 'deep', type: 'article', data: { date: '2026-05-01' } };
        const plain = { id: uuidv4(), parent: root.id, slug: 'plain', type: 'article', data: { date: '2026-06-01' } };
        for (const page of [root, de, en, deOne, deTwo, deOwn, enOne, enInDe, enDeep, plain]) {
          await repository.replacePage(page, null);
        }
        const selection = { pick: 'pages', type: 'article', order: [{ property: 'date', direction: 'desc' }] };
        const select = (options, extra = {}) => repository.selectPages({ ...selection, ...extra }, ['article'], {}, options);

        expect(ids(await select({ locale: 'de-DE' }))).toEqual([deOwn.id, deTwo.id, deOne.id]);
        expect(ids(await select({ locale: 'en-US' }))).toEqual([enDeep.id, enOne.id]);
        expect(ids(await select({ exclude: deOwn.id, locale: 'de-DE' }))).toEqual([deTwo.id, deOne.id]);
        const limited = await select({ exclude: deTwo.id, locale: 'de-DE' }, { limit: 1, offset: 1 });
        expect({ total: limited.total, ids: ids(limited) }).toEqual({ total: 2, ids: [deOne.id] });
        expect((await select({})).total).toBe(6);
        expect(ids(await select({ exclude: plain.id }, { limit: 1 }))).toEqual([enDeep.id]);
        expect(await select({ locale: 'fr-FR' })).toEqual({ total: 0, entries: [] });
      });

      test('picks listed pages in the listed order, restricted by type, filter and branch, before counting and limiting', async () => {
        const root = { id: uuidv4(), isRoot: true, slug: '' };
        const a = { id: uuidv4(), parent: root.id, slug: 'a', type: 'section' };
        const one = { id: uuidv4(), parent: a.id, slug: 'one', type: 'article', data: { date: '2026-01-01', category: 'x' } };
        const two = { id: uuidv4(), parent: root.id, slug: 'two', type: 'report', data: { date: '2026-02-01', category: 'y' } };
        const three = { id: uuidv4(), parent: a.id, slug: 'three', type: 'article', data: { date: '2026-03-01', category: 'x' } };
        for (const page of [root, a, one, two, three]) {
          await repository.replacePage(page, null);
        }
        const all = ['default', 'section', 'article', 'report'];
        const select = (extra, types = all, options) => repository.selectPages({ pick: 'pages', ...extra }, types, {}, options);
        const missing = uuidv4();

        expect(ids(await select({ ids: [three.id, a.id, missing, one.id] }))).toEqual([three.id, a.id, one.id]);
        expect((await select({ ids: [three.id, a.id, missing, one.id] })).total).toBe(3);
        const limited = await select({ type: 'article', ids: [two.id, a.id, three.id, one.id], limit: 1 }, ['article', 'report']);
        expect({ total: limited.total, ids: ids(limited) }).toEqual({ total: 3, ids: [two.id] });
        expect(ids(await select({ ids: [two.id, three.id, one.id], offset: 1 }))).toEqual([three.id, one.id]);
        expect(ids(await select({ ids: [one.id, three.id, two.id], order: [{ property: 'date', direction: 'desc' }] }))).toEqual([three.id, two.id, one.id]);
        expect(ids(await select({ ids: [two.id, three.id, one.id], filter: [{ property: 'category', equals: 'x' }] }))).toEqual([three.id, one.id]);
        expect(ids(await select({ ids: [two.id, three.id, one.id], below: a.id }))).toEqual([three.id, one.id]);
        expect(ids(await select({ ids: [two.id, three.id, one.id] }, all, { exclude: three.id }))).toEqual([two.id, one.id]);
        expect(await select({ ids: [missing] })).toEqual({ total: 0, entries: [] });
      });

      test('picks listed independent items only, in the listed order', async () => {
        const first = await news({ date: '2026-01-01' });
        const second = await news({ date: '2026-01-02' }, 'news-press');
        const page = { id: uuidv4() };
        const embedded = item('news');
        await repository.replacePage(page, plan({ main: [{ item: embedded.id }] }, [{ item: embedded, slots: {}, holder: { kind: 'page', id: page.id } }]));

        const result = await repository.selectItems({ pick: 'items', ids: [second.id, embedded.id, first.id] }, ['news', 'news-press']);

        expect(result).toEqual({ total: 2, entries: [second, first] });
      });
    });

    describe('selections after later writes', () => {
      const ids = result => result.entries.map(entry => entry.id);
      const put = async (...pages) => {
        for (const page of pages) {
          await repository.replacePage(page, null);
        }
      };
      const articles = async (locale, extra = {}) =>
        ids(await repository.selectPages({ pick: 'pages', type: 'article', ...extra }, ['article'], {}, { locale })).sort();
      const sorted = (...pages) => pages.map(page => page.id).sort();

      describe('effective locale', () => {
        let root, de, en, section, one, two;

        beforeEach(async () => {
          root = { id: uuidv4(), isRoot: true, slug: '' };
          de = { id: uuidv4(), parent: root.id, slug: 'de', locale: 'de-DE' };
          en = { id: uuidv4(), parent: root.id, slug: 'en', locale: 'en-US' };
          section = { id: uuidv4(), parent: de.id, slug: 'section' };
          one = { id: uuidv4(), parent: section.id, slug: 'one', type: 'article' };
          two = { id: uuidv4(), parent: one.id, slug: 'two', type: 'article' };
          await put(root, de, en, section, one, two);
        });

        test('follows a page and its subtree moved to another branch', async () => {
          await put({ ...section, parent: en.id });

          expect(await articles('en-US')).toEqual(sorted(one, two));
          expect(await articles('de-DE')).toEqual([]);

          await put({ ...one, parent: de.id });

          expect(await articles('de-DE')).toEqual(sorted(one, two));
          expect(await articles('en-US')).toEqual([]);
        });

        test('follows the locale of an ancestor being set, changed and removed', async () => {
          await put({ ...de, locale: 'de-AT' });
          expect(await articles('de-AT')).toEqual(sorted(one, two));
          expect(await articles('de-DE')).toEqual([]);

          await put({ ...section, locale: 'fr-FR' });
          expect(await articles('fr-FR')).toEqual(sorted(one, two));
          expect(await articles('de-AT')).toEqual([]);

          await put(section);
          expect(await articles('de-AT')).toEqual(sorted(one, two));

          const { locale, ...withoutLocale } = de;
          expect(locale).toBe('de-DE');
          await put(withoutLocale);
          expect(await articles('de-AT')).toEqual([]);
          expect(await articles('de-DE')).toEqual([]);

          await put({ ...root, locale: 'it-IT' });
          expect(await articles('it-IT')).toEqual(sorted(one, two));
        });

        test('keeps a page with its own locale when an ancestor changes', async () => {
          const own = { id: uuidv4(), parent: section.id, slug: 'own', type: 'article', locale: 'en-GB' };
          const below = { id: uuidv4(), parent: own.id, slug: 'below', type: 'article' };
          await put(own, below);

          await put({ ...de, locale: 'de-AT' });

          expect(await articles('en-GB')).toEqual(sorted(own, below));
          expect(await articles('de-AT')).toEqual(sorted(one, two));
        });

        test('gives a page stored before its parent the parent\'s locale once the parent is stored', async () => {
          const later = { id: uuidv4(), parent: en.id, slug: 'later' };
          const early = { id: uuidv4(), parent: later.id, slug: 'early', type: 'article' };
          const earlier = { id: uuidv4(), parent: early.id, slug: 'earlier', type: 'article' };
          await put(earlier, early);
          expect(await articles('en-US')).toEqual([]);

          await put(later);

          expect(await articles('en-US')).toEqual(sorted(early, earlier));
        });

        test('drops the inherited locale when an ancestor is removed, and restores it when stored again', async () => {
          expect(await repository.removePage(section.id)).toBe(true);
          expect(await articles('de-DE')).toEqual([]);

          await put(section);
          expect(await articles('de-DE')).toEqual(sorted(one, two));
        });

        test('ends on a cycle of parents', async () => {
          const a = { id: uuidv4(), slug: 'a', type: 'article' };
          const b = { id: uuidv4(), parent: a.id, slug: 'b', type: 'article' };
          await put(b, { ...a, parent: b.id });
          expect(await articles('de-DE')).toEqual(sorted(one, two));

          await put({ ...a, parent: b.id, locale: 'nl-NL' });
          expect(await articles('nl-NL')).toEqual(sorted(a, b));

          await put({ ...a, parent: b.id });
          expect(await articles('nl-NL')).toEqual([]);
        });

        test('picks the pages below a page in a cycle of parents, but not that page itself', async () => {
          const a = { id: uuidv4(), slug: 'a', type: 'article' };
          const b = { id: uuidv4(), parent: a.id, slug: 'b', type: 'article' };
          const c = { id: uuidv4(), parent: a.id, slug: 'c', type: 'article' };
          await put(b, c, { ...a, parent: b.id });
          const below = async page => ids(await repository.selectPages({ pick: 'pages', type: 'article', below: page.id }, ['article'])).sort();

          expect(await below(a)).toEqual(sorted(b, c));
          expect(await below(b)).toEqual(sorted(a, c));
          expect(await below(c)).toEqual([]);
        });

        test('counts and limits after the change', async () => {
          await put({ ...section, parent: en.id });

          const result = await repository.selectPages({ pick: 'pages', type: 'article', limit: 1 }, ['article'], {}, { locale: 'en-US', exclude: one.id });

          expect({ total: result.total, ids: ids(result) }).toEqual({ total: 1, ids: [two.id] });
        });
      });

      describe('filters on list properties', () => {
        const news = async (data, type = 'news') => {
          const record = item(type, data);
          await repository.replaceIndependentItem({ item: record, slots: {}, embedded: [] });
          return record;
        };
        const select = async (filter, types = ['news']) =>
          ids(await repository.selectItems({ pick: 'items', type: types[0], filter }, types)).sort();

        test('follows an entry whose values change, and a removed entry', async () => {
          const a = await news({ categories: ['sport', 'local'] });
          const b = await news({ categories: ['culture'] });
          expect(await select([{ property: 'categories', equals: 'sport' }])).toEqual([a.id]);

          await repository.replaceIndependentItem({ item: { ...a, data: { categories: ['culture'] } }, slots: {}, embedded: [] });
          expect(await select([{ property: 'categories', equals: 'sport' }])).toEqual([]);
          expect(await select([{ property: 'categories', equals: 'culture' }])).toEqual([a.id, b.id].sort());

          await repository.replaceIndependentItem({ item: { ...a, data: {} }, slots: {}, embedded: [] });
          expect(await select([{ property: 'categories', in: ['culture', 'sport'] }])).toEqual([b.id]);

          expect((await repository.removeIndependentItem(b.id)).removed).toBe(true);
          expect(await select([{ property: 'categories', equals: 'culture' }])).toEqual([]);

          const c = await news({ categories: ['culture'] });
          expect(await select([{ property: 'categories', equals: 'culture' }])).toEqual([c.id]);
        });

        test('does not pick an embedded item with matching values', async () => {
          const independent = await news({ categories: ['sport'] });
          const page = { id: uuidv4() };
          const embedded = item('news', { categories: ['sport'] });
          await repository.replacePage(page, plan({ main: [{ item: embedded.id }] }, [{ item: embedded, slots: {}, holder: { kind: 'page', id: page.id } }]));
          const holder = await news({ categories: ['other'] });
          const inner = item('news', { categories: ['sport'] });
          await repository.replaceIndependentItem({ item: holder, slots: { main: [{ item: inner.id }] }, embedded: [{ item: inner, slots: {}, holder: { kind: 'item', id: holder.id } }] });

          const result = await repository.selectItems({ pick: 'items', type: 'news', filter: [{ property: 'categories', equals: 'sport' }] }, ['news']);

          expect({ total: result.total, ids: ids(result) }).toEqual({ total: 1, ids: [independent.id] });
        });

        test('matches values of mixed kinds and never an object', async () => {
          const mixed = await news({ tags: [1, 'x', true, { x: 'y' }, null] });
          const object = await news({ tags: { x: 'x' } });
          const scalar = await news({ tags: 'x' });
          const nested = await news({ meta: { tags: ['deep'] } });

          expect(await select([{ property: 'tags', equals: 'x' }])).toEqual([mixed.id, scalar.id].sort());
          expect(await select([{ property: 'tags', equals: '1' }])).toEqual([mixed.id]);
          expect(await select([{ property: 'tags', equals: 'true' }])).toEqual([mixed.id]);
          expect(await select([{ property: 'tags', from: 0, to: 2 }])).toEqual([mixed.id]);
          expect(await select([{ property: 'tags', from: 'w', to: 'y' }])).toEqual([mixed.id, scalar.id].sort());
          expect(await select([{ property: 'tags', equals: 'y' }])).toEqual([]);
          expect(await select([{ property: 'meta.tags', equals: 'deep' }])).toEqual([nested.id]);
          expect(object.id).toBeDefined();
        });

        test('keeps the values of pages and items apart, and follows page writes', async () => {
          const entry = await news({ categories: ['sport'] });
          const root = { id: uuidv4(), isRoot: true, slug: '' };
          const page = { id: uuidv4(), parent: root.id, slug: 'p', type: 'article', data: { categories: ['culture'] } };
          await put(root, page);
          const pages = async value => ids(await repository.selectPages({ pick: 'pages', type: 'article', filter: [{ property: 'categories', equals: value }] }, ['article']));

          expect(await pages('culture')).toEqual([page.id]);
          expect(await pages('sport')).toEqual([]);
          expect(await select([{ property: 'categories', equals: 'culture' }])).toEqual([]);
          expect(await select([{ property: 'categories', equals: 'sport' }])).toEqual([entry.id]);

          await put({ ...page, data: { categories: ['sport'] } });
          expect(await pages('sport')).toEqual([page.id]);
          expect(await pages('culture')).toEqual([]);

          await repository.removePage(page.id);
          expect(await pages('sport')).toEqual([]);
        });
      });

      describe('orderings over several types', () => {
        const TYPES = ['article', 'event', 'report'];
        const DATES = ['2026-03-01', '2026-01-15', undefined, '2026-03-01', '2025-12-31', '2026-07-04', undefined, '2026-01-15', '2026-02-02'];

        /** The expected order: missing values last in both directions, then the value, then the id. */
        const reference = (entries, direction) => [...entries].sort((a, b) => {
          const x = a.data.date;
          const y = b.data.date;
          if ((x === undefined) !== (y === undefined)) {
            return x === undefined ? 1 : -1;
          }
          if (x !== y) {
            return (x < y ? -1 : 1) * (direction === 'desc' ? -1 : 1);
          }
          return a.id < b.id ? -1 : 1;
        }).map(entry => entry.id);

        const check = async (select, entries) => {
          for (const direction of ['asc', 'desc']) {
            const expected = reference(entries, direction);
            for (const [limit, offset] of [[undefined, undefined], [1, 0], [3, 0], [4, 2], [2, 7], [5, 20], [0, 0]]) {
              for (const kinds of [{}, { date: 'string' }]) {
                const result = await select({ order: [{ property: 'date', direction }], limit, offset }, kinds);
                const start = offset || 0;
                const want = expected.slice(start, limit === undefined ? undefined : start + limit);
                expect({ direction, limit, offset, kinds, total: result.total, ids: ids(result) })
                  .toEqual({ direction, limit, offset, kinds, total: entries.length, ids: want });
              }
            }
          }
        };

        test('orders items of several types, with limit and offset', async () => {
          const entries = [];
          for (const [index, date] of DATES.entries()) {
            const record = item(TYPES[index % TYPES.length], date === undefined ? {} : { date });
            await repository.replaceIndependentItem({ item: record, slots: {}, embedded: [] });
            entries.push(record);
          }

          await check((selection, kinds) => repository.selectItems({ pick: 'items', type: TYPES, ...selection }, TYPES, kinds), entries);
        });

        test('orders pages of several types, with holder, locale and a list filter', async () => {
          const root = { id: uuidv4(), isRoot: true, slug: '' };
          const de = { id: uuidv4(), parent: root.id, slug: 'de', locale: 'de-DE' };
          const en = { id: uuidv4(), parent: root.id, slug: 'en', locale: 'en-US' };
          await put(root, de, en);
          const entries = [];
          for (const [index, date] of [...DATES, ...DATES].entries()) {
            const german = index < DATES.length;
            const page = {
              id: uuidv4(), parent: german ? de.id : en.id, slug: `p${index}`, type: TYPES[index % TYPES.length],
              data: { ...(date === undefined ? {} : { date }), categories: index % 4 === 0 ? ['other'] : ['news', 'other'] }
            };
            await put(page);
            entries.push(page);
          }
          const holder = entries[3];
          const expected = entries.filter((page, index) => index < DATES.length && page !== holder && page.data.categories.includes('news'));

          await check((selection, kinds) => repository.selectPages(
            { pick: 'pages', type: TYPES, filter: [{ property: 'categories', in: ['news', 'sport'] }], ...selection },
            TYPES, kinds, { exclude: holder.id, locale: 'de-DE' }
          ), expected);
        });
      });
    });

    test('clear removes all content', async () => {
      const page = { id: uuidv4() };
      const embedded = item('text');
      await repository.replacePage(page, plan({ main: [{ item: embedded.id }] }, [{ item: embedded, slots: {}, holder: { kind: 'page', id: page.id } }]));
      await putItem(item('news'));

      await repository.putShared('labels', null, { more: 'more' });

      await repository.clear();

      expect(await repository.listShared()).toEqual([]);
      expect(await repository.listPages()).toEqual([]);
      expect(await repository.listItems()).toEqual([]);
      expect(await repository.slotsOf('page', page.id)).toEqual({});
    });
  });
}
