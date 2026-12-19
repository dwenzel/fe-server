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

  beforeEach(() => {
    store = new ContentStore(registry);
    pages = new PagesMiddleware(mockLogger, store);
    delivery = new ContentDelivery(registry, store, new SelectionResolver(registry, store, pages));
  });

  const putItem = (item) => {
    const result = store.prepareIndependentItem(item);
    expect(result.violations).toEqual([]);
    store.applyIndependentItem(result.plan);
    return item;
  };

  const addItem = (type, data, extra = {}) => putItem({ id: uuidv4(), type, data, ...extra });

  const addPage = (page) => {
    const req = { body: page, params: { id: page.id }, method: 'POST' };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    pages.validatePage(req, res, () => pages.createPage(req, res));
    expect(res.json.mock.calls[0][0]).toMatchObject({ id: page.id });
    expect(res.status).toHaveBeenCalledWith(201);
    return page;
  };

  const deliver = (page) => delivery.page(pages.getDeliveredPage(page.id));

  test('delivers a page without items with no slot entries', () => {
    const page = addPage({ id: uuidv4(), name: 'Empty', slug: '', isRoot: true });
    const delivered = deliver(page);
    expect(delivered.slots).toEqual({});
    expect(delivered).not.toHaveProperty('selected');
  });

  test('delivers nested items by slot and in order', () => {
    const first = { id: uuidv4(), type: 'text', data: { text: 'first' } };
    const second = { id: uuidv4(), type: 'text', data: { text: 'second' } };
    const columns = { id: uuidv4(), type: 'columns', slots: { left: [first, second] } };
    const page = addPage({ id: uuidv4(), name: 'Nested', slug: '', isRoot: true, slots: { main: [columns] } });

    const delivered = deliver(page);
    expect(delivered.slots.main).toHaveLength(1);
    expect(delivered.slots.main[0]).toMatchObject({ id: columns.id, type: 'columns' });
    expect(delivered.slots.main[0].slots.left.map(item => item.data.text)).toEqual(['first', 'second']);
    expect(delivered.slots.main[0].slots.left[0].slots).toEqual({});
  });

  test('delivers a reference as the current content of the item', () => {
    const shared = addItem('text', { text: 'before' });
    const page = addPage({ id: uuidv4(), name: 'Ref', slug: '', isRoot: true, slots: { main: [{ ref: shared.id }] } });
    putItem({ ...shared, data: { text: 'after' } });

    const delivered = deliver(page);
    expect(delivered.slots.main).toEqual([{ id: shared.id, type: 'text', data: { text: 'after' }, slots: {} }]);
  });

  test('delivers what a selection in an embedded item picks, next to its data', () => {
    addItem('news', { date: '2026-01-01', text: 'older' });
    const newer = addItem('news', { date: '2026-02-01', text: 'newer' });
    const selection = { pick: 'items', type: 'news', order: [{ property: 'date', direction: 'desc' }], limit: 1 };
    const list = { id: uuidv4(), type: 'list', data: { entries: selection } };
    const page = addPage({ id: uuidv4(), name: 'List', slug: '', isRoot: true, slots: { main: [list] } });

    const delivered = deliver(page).slots.main[0];
    expect(delivered.data.entries).toEqual(selection);
    expect(delivered.selected.entries.total).toBe(2);
    expect(delivered.selected.entries.entries).toEqual([{ id: newer.id, type: 'news', data: newer.data, slots: {} }]);
  });

  test('resolves a selection each time: a new entry appears and a removed one disappears', () => {
    const list = { id: uuidv4(), type: 'list', data: { entries: { pick: 'items', type: 'news' } } };
    const page = addPage({ id: uuidv4(), name: 'List', slug: '', isRoot: true, slots: { main: [list] } });
    expect(deliver(page).slots.main[0].selected.entries.total).toBe(0);

    const entry = addItem('news', { text: 'new' });
    expect(deliver(page).slots.main[0].selected.entries.entries.map(item => item.id)).toEqual([entry.id]);

    store.removeIndependentItem(entry.id);
    expect(deliver(page).slots.main[0].selected.entries.entries).toEqual([]);
  });

  test('delivers a selection of pages in page data with paths and without slots', () => {
    const root = addPage({ id: uuidv4(), name: 'Home', slug: '', isRoot: true });
    const child = addPage({ id: uuidv4(), name: 'Child', slug: 'child', parent: root.id, slots: { main: [{ id: uuidv4(), type: 'text', data: {} }] } });
    const section = addPage({
      id: uuidv4(), name: 'Section', slug: 'section', parent: root.id, type: 'section',
      data: { teaser: { pick: 'pages', type: 'default', below: root.id } }
    });

    const selected = deliver(section).selected.teaser;
    expect(selected.total).toBe(1);
    expect(selected.entries).toEqual([{ id: child.id, type: 'default', data: {}, metadata: {}, path: '/child' }]);
  });

  test('delivers an item picked by its own selection without its slots and selections', () => {
    const footer = { id: uuidv4(), type: 'text', data: { text: 'footer' } };
    const list = addItem('list', { entries: { pick: 'items', type: 'list' } }, { slots: { footer: [footer] } });

    const delivered = delivery.item(list.id);
    expect(delivered.slots.footer.map(item => item.id)).toEqual([footer.id]);
    expect(delivered.selected.entries.entries).toEqual([{ id: list.id, type: 'list', data: list.data }]);
  });

  test('returns null for an item that is not stored', () => {
    expect(delivery.item(uuidv4())).toBeNull();
  });
});
