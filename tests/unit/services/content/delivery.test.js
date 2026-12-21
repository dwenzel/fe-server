/**
 * Unit tests for the delivery of content: item tree, references and selections resolved
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, beforeEach, jest, expect } from '@jest/globals';
import { TypeRegistry } from '../../../../src/services/types/type-registry.js';
import { ContentStore } from '../../../../src/services/content/content-store.js';
import { SelectionResolver } from '../../../../src/services/content/selections.js';
import { ContentDelivery } from '../../../../src/services/content/delivery.js';
import PagesMiddleware from '../../../../src/middleware/pages.js';

const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };

const registry = new TypeRegistry([
  { name: 'default', kind: 'page', slots: { main: {} } },
  { name: 'section', kind: 'page', schema: { type: 'object', properties: { teaser: { $ref: 'selection' } } }, slots: { main: {} } },
  { name: 'columns', kind: 'item', slots: { left: {}, right: {} } },
  { name: 'text', kind: 'item', schema: { type: 'object', properties: { text: { type: 'string' } } } },
  { name: 'news', kind: 'item', schema: { type: 'object', properties: { date: { type: 'string' }, text: { type: 'string' } } } },
  { name: 'list', kind: 'item', schema: { type: 'object', properties: { entries: { $ref: 'selection' } } }, slots: { footer: {} } }
]);

describe('Content delivery', () => {
  let store;
  let pages;
  let delivery;

  beforeEach(async () => {
    store = new ContentStore(registry);
    pages = new PagesMiddleware(mockLogger, store);
    delivery = new ContentDelivery(registry, store, new SelectionResolver(registry, store, pages));
  });

  const putItem = async (item) => {
    const result = await store.prepareIndependentItem(item);
    expect(result.violations).toEqual([]);
    await store.applyIndependentItem(result.plan);
    return item;
  };

  const addItem = async (type, data, extra = {}) => putItem({ id: uuidv4(), type, data, ...extra });

  const addPage = async (page) => {
    const req = { body: page, params: { id: page.id }, method: 'POST' };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    let created;
    await pages.validatePage(req, res, () => { created = pages.createPage(req, res); });
    await created;
    expect(res.json.mock.calls[0][0]).toMatchObject({ id: page.id });
    expect(res.status).toHaveBeenCalledWith(201);
    return page;
  };

  const deliver = async (page) => delivery.page(await pages.getDeliveredPage(page.id));

  test('delivers a page without items with no slot entries', async () => {
    const page = await addPage({ id: uuidv4(), name: 'Empty', slug: '', isRoot: true });
    const delivered = await deliver(page);
    expect(delivered.slots).toEqual({});
    expect(delivered).not.toHaveProperty('selected');
  });

  test('delivers nested items by slot and in order', async () => {
    const first = { id: uuidv4(), type: 'text', data: { text: 'first' } };
    const second = { id: uuidv4(), type: 'text', data: { text: 'second' } };
    const columns = { id: uuidv4(), type: 'columns', slots: { left: [first, second] } };
    const page = await addPage({ id: uuidv4(), name: 'Nested', slug: '', isRoot: true, slots: { main: [columns] } });

    const delivered = await deliver(page);
    expect(delivered.slots.main).toHaveLength(1);
    expect(delivered.slots.main[0]).toMatchObject({ id: columns.id, type: 'columns' });
    expect(delivered.slots.main[0].slots.left.map(item => item.data.text)).toEqual(['first', 'second']);
    expect(delivered.slots.main[0].slots.left[0].slots).toEqual({});
  });

  test('delivers a reference as the current content of the item', async () => {
    const shared = await addItem('text', { text: 'before' });
    const page = await addPage({ id: uuidv4(), name: 'Ref', slug: '', isRoot: true, slots: { main: [{ ref: shared.id }] } });
    await putItem({ ...shared, data: { text: 'after' } });

    const delivered = await deliver(page);
    expect(delivered.slots.main).toEqual([{ id: shared.id, type: 'text', data: { text: 'after' }, slots: {} }]);
  });

  test('delivers what a selection in an embedded item picks, next to its data', async () => {
    await addItem('news', { date: '2026-01-01', text: 'older' });
    const newer = await addItem('news', { date: '2026-02-01', text: 'newer' });
    const selection = { pick: 'items', type: 'news', order: [{ property: 'date', direction: 'desc' }], limit: 1 };
    const list = { id: uuidv4(), type: 'list', data: { entries: selection } };
    const page = await addPage({ id: uuidv4(), name: 'List', slug: '', isRoot: true, slots: { main: [list] } });

    const delivered = (await deliver(page)).slots.main[0];
    expect(delivered.data.entries).toEqual(selection);
    expect(delivered.selected.entries.total).toBe(2);
    expect(delivered.selected.entries.entries).toEqual([{ id: newer.id, type: 'news', data: newer.data, slots: {} }]);
  });

  test('resolves a selection each time: a new entry appears and a removed one disappears', async () => {
    const list = { id: uuidv4(), type: 'list', data: { entries: { pick: 'items', type: 'news' } } };
    const page = await addPage({ id: uuidv4(), name: 'List', slug: '', isRoot: true, slots: { main: [list] } });
    expect((await deliver(page)).slots.main[0].selected.entries.total).toBe(0);

    const entry = await addItem('news', { text: 'new' });
    expect((await deliver(page)).slots.main[0].selected.entries.entries.map(item => item.id)).toEqual([entry.id]);

    await store.removeIndependentItem(entry.id);
    expect((await deliver(page)).slots.main[0].selected.entries.entries).toEqual([]);
  });

  test('delivers a selection of pages in page data with paths and without slots', async () => {
    const root = await addPage({ id: uuidv4(), name: 'Home', slug: '', isRoot: true });
    const child = await addPage({ id: uuidv4(), name: 'Child', slug: 'child', parent: root.id, slots: { main: [{ id: uuidv4(), type: 'text', data: {} }] } });
    const section = await addPage({
      id: uuidv4(), name: 'Section', slug: 'section', parent: root.id, type: 'section',
      data: { teaser: { pick: 'pages', type: 'default', below: root.id } }
    });

    const selected = (await deliver(section)).selected.teaser;
    expect(selected.total).toBe(1);
    expect(selected.entries).toEqual([{ id: child.id, type: 'default', data: {}, metadata: {}, path: '/child' }]);
  });

  test('delivers an item picked by its own selection without its slots and selections', async () => {
    const footer = { id: uuidv4(), type: 'text', data: { text: 'footer' } };
    const list = await addItem('list', { entries: { pick: 'items', type: 'list' } }, { slots: { footer: [footer] } });

    const delivered = await delivery.item(list.id);
    expect(delivered.slots.footer.map(item => item.id)).toEqual([footer.id]);
    expect(delivered.selected.entries.entries).toEqual([{ id: list.id, type: 'list', data: list.data }]);
  });

  test('returns null for an item that is not stored', async () => {
    expect(await delivery.item(uuidv4())).toBeNull();
  });

  describe('holding page of selections', () => {
    test('a selection in the page and one in a nested item receive the page and its effective locale; an item by id none', async () => {
      const spy = jest.spyOn(delivery.selectionResolver, 'resolve');
      const list = await addItem('list', { entries: { pick: 'items', type: 'news' } });
      const root = await addPage({ id: uuidv4(), name: 'Start', slug: '', isRoot: true, locale: 'de-DE' });
      const page = await addPage({
        id: uuidv4(), parent: root.id, slug: 'section', type: 'section',
        data: { teaser: { pick: 'pages', type: 'default' } },
        slots: { main: [{ id: uuidv4(), type: 'columns', slots: { left: [{ ref: list.id }] } }] }
      });

      await deliver(page);
      const holder = { id: page.id, locale: 'de-DE' };
      expect(spy.mock.calls.map(call => call[1])).toEqual([holder, holder]);

      spy.mockClear();
      await delivery.item(list.id);
      expect(spy.mock.calls.map(call => call[1])).toEqual([undefined]);
    });

    test('a page without effective locale is a holder without locale', async () => {
      const spy = jest.spyOn(delivery.selectionResolver, 'resolve');
      const page = await addPage({ id: uuidv4(), name: 'Start', slug: '', isRoot: true, type: 'section', data: { teaser: { pick: 'pages', type: 'default' } } });

      await deliver(page);
      expect(spy.mock.calls.map(call => call[1])).toEqual([{ id: page.id }]);
    });
  });
});
