/**
 * Unit tests for the content store: embedded and independent items, slots and references
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeEach } from '@jest/globals';
import { TypeRegistry } from '../../../../src/services/types/type-registry.js';
import { ContentStore } from '../../../../src/services/content/content-store.js';

const registry = new TypeRegistry([
  { name: 'default', kind: 'page', slots: { main: {}, aside: {} } },
  { name: 'text', kind: 'item', schema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } },
  { name: 'columns', kind: 'item', slots: { left: {}, right: {} } },
  {
    name: 'teaser',
    kind: 'item',
    schema: {
      type: 'object',
      required: ['headline'],
      properties: { headline: { type: 'string' }, link: { type: 'object', properties: { href: { type: 'string' } } } }
    },
    slots: { more: {} }
  }
]);

const text = (value, id = uuidv4()) => ({ id, type: 'text', data: { text: value } });

describe('ContentStore', () => {
  let store;

  const writePage = (page) => {
    const result = store.preparePageSlots(page);
    if (!result.violations.length) {
      store.applySlots('page', page.id, result.plan);
    }
    return result.violations;
  };

  const writeItem = (item) => {
    const result = store.prepareIndependentItem(item);
    if (!result.violations.length && !result.conflict) {
      store.applyIndependentItem(result.plan);
    }
    return result;
  };

  beforeEach(() => {
    store = new ContentStore(registry);
  });

  describe('item validation', () => {
    test('names an undefined type', () => {
      const { violations } = store.prepareIndependentItem({ id: uuidv4(), type: 'unknown', data: {} });

      expect(violations).toEqual([{ location: '/type', message: 'undefined item type "unknown"' }]);
    });

    test('requires id and type and a UUID as id', () => {
      expect(store.prepareIndependentItem({ type: 'text' }).violations).toEqual([{ location: '/id', message: 'id is required' }]);
      expect(store.prepareIndependentItem({ id: 'abc', type: 'text' }).violations).toEqual([{ location: '/id', message: 'id must be a UUID' }]);
      expect(store.prepareIndependentItem({ id: uuidv4() }).violations).toEqual([{ location: '/type', message: 'type is required' }]);
    });

    test('lists a missing required property with its location', () => {
      const { violations } = store.prepareIndependentItem({ id: uuidv4(), type: 'teaser', data: { link: {} } });

      expect(violations).toEqual([{ location: '/data/headline', message: "must have required property 'headline'" }]);
    });

    test('validates an empty object when data is missing', () => {
      expect(store.prepareIndependentItem({ id: uuidv4(), type: 'text' }).violations)
        .toEqual([{ location: '/data/text', message: "must have required property 'text'" }]);
      expect(store.prepareIndependentItem({ id: uuidv4(), type: 'columns' }).violations).toEqual([]);
    });

    test('stores nested data unchanged', () => {
      const item = { id: uuidv4(), type: 'teaser', data: { headline: 'Hello', link: { href: '/about' } } };

      expect(writeItem(item).violations).toEqual([]);
      expect(store.getItem(item.id)).toEqual({ ...item, slots: {} });
    });

    test('rejects the retired properties parent, attributes and content', () => {
      const { violations } = store.prepareIndependentItem({
        id: uuidv4(), type: 'text', data: { text: 'x' }, parent: uuidv4(), attributes: {}, content: 'x'
      });

      expect(violations.map(v => v.location)).toEqual(['/parent', '/attributes', '/content']);
    });
  });

  describe('slots', () => {
    test('stores two columns with embedded items in the submitted order', () => {
      const [a, b, c] = [text('a'), text('b'), text('c')];
      const columns = { id: uuidv4(), type: 'columns', slots: { left: [a, b], right: [c] } };

      expect(writeItem(columns).violations).toEqual([]);
      expect(store.getItem(columns.id).slots).toEqual({ left: [{ id: a.id }, { id: b.id }], right: [{ id: c.id }] });
      expect(store.getItem(a.id)).toEqual({ ...a, slots: {} });
      expect(store.holderOf(a.id)).toEqual({ kind: 'item', id: columns.id });
    });

    test('names the defined slots when a slot is not defined', () => {
      const { violations } = store.prepareIndependentItem({ id: uuidv4(), type: 'columns', slots: { middle: [] } });

      expect(violations).toEqual([{
        location: '/slots/middle',
        message: 'slot "middle" is not defined for item type "columns"; defined slots: left, right'
      }]);
    });

    test('rejects an invalid embedded item with its location', () => {
      const { violations } = store.prepareIndependentItem({
        id: uuidv4(), type: 'columns', slots: { left: [text('ok'), { id: uuidv4(), type: 'text', data: {} }] }
      });

      expect(violations).toEqual([{ location: '/slots/left/1/data/text', message: "must have required property 'text'" }]);
    });

    test('validates the slots of embedded items recursively', () => {
      const inner = { id: uuidv4(), type: 'columns', slots: { left: [{ id: uuidv4(), type: 'unknown' }] } };
      const { violations } = store.prepareIndependentItem({ id: uuidv4(), type: 'columns', slots: { right: [inner] } });

      expect(violations).toEqual([{ location: '/slots/right/0/slots/left/0/type', message: 'undefined item type "unknown"' }]);
    });

    test('rejects the same embedded id twice in one write', () => {
      const a = text('a');
      const { violations } = store.prepareIndependentItem({ id: uuidv4(), type: 'columns', slots: { left: [a], right: [a] } });

      expect(violations).toEqual([{ location: '/slots/right/0/id', message: `item ${a.id} occurs more than once` }]);
    });

    test('reorders entries without changing them', () => {
      const [a, b] = [text('a'), text('b')];
      const page = { id: uuidv4(), type: 'default', slots: { main: [a, b] } };
      writePage(page);

      expect(writePage({ ...page, slots: { main: [b, a] } })).toEqual([]);
      expect(store.publicSlots('page', page.id)).toEqual({ main: [{ id: b.id }, { id: a.id }] });
      expect(store.getItem(a.id)).toEqual({ ...a, slots: {} });
    });
  });

  describe('embedded items', () => {
    test('removes an embedded item that the parent no longer contains', () => {
      const [a, b, c] = [text('a'), text('b'), text('c')];
      const page = { id: uuidv4(), type: 'default', slots: { main: [a, b, c] } };
      writePage(page);

      writePage({ ...page, slots: { main: [a, b] } });

      expect(store.hasItem(c.id)).toBe(false);
      expect(store.hasItem(a.id)).toBe(true);
    });

    test('removes nested embedded items with the page', () => {
      const [x, y] = [text('x'), text('y')];
      const columns = { id: uuidv4(), type: 'columns', slots: { left: [x], right: [y] } };
      const page = { id: uuidv4(), type: 'default', slots: { main: [columns] } };
      writePage(page);

      store.removePage(page.id);

      expect([columns.id, x.id, y.id].map(id => store.hasItem(id))).toEqual([false, false, false]);
    });

    test('answers a direct write or removal with a conflict that names the holder', () => {
      const a = text('a');
      const page = { id: uuidv4(), type: 'default', slots: { main: [a] } };
      writePage(page);

      expect(store.prepareIndependentItem({ ...a, data: { text: 'changed' } }).conflict)
        .toEqual({ holder: { kind: 'page', id: page.id } });
      expect(store.removeIndependentItem(a.id)).toEqual({ removed: false, conflict: { holder: { kind: 'page', id: page.id } } });
      expect(store.getItem(a.id).data).toEqual({ text: 'a' });
    });

    test('refuses an item embedded in another page', () => {
      const a = text('a');
      const first = { id: uuidv4(), type: 'default', slots: { main: [a] } };
      writePage(first);

      expect(writePage({ id: uuidv4(), type: 'default', slots: { main: [a] } }))
        .toEqual([{ location: '/slots/main/0/id', message: `item ${a.id} is embedded in page ${first.id}` }]);
    });

    test('refuses to embed an independent item', () => {
      const a = text('a');
      writeItem(a);

      expect(writePage({ id: uuidv4(), type: 'default', slots: { main: [a] } }))
        .toEqual([{ location: '/slots/main/0/id', message: `item ${a.id} is an independent item; refer to it with { "ref": "${a.id}" }` }]);
    });

    test('a page type without the slot rejects the whole write and keeps the stored state', () => {
      const a = text('a');
      const page = { id: uuidv4(), type: 'default', slots: { main: [a] } };
      writePage(page);

      const violations = writePage({ ...page, slots: { main: [text('b')], footer: [] } });

      expect(violations.map(v => v.location)).toEqual(['/slots/footer']);
      expect(store.publicSlots('page', page.id)).toEqual({ main: [{ id: a.id }] });
    });
  });

  describe('independent items and references', () => {
    test('stores an item that no page refers to', () => {
      const a = text('a');

      expect(writeItem(a).violations).toEqual([]);
      expect(store.isIndependent(a.id)).toBe(true);
    });

    test('lets two pages refer to one item and replaces it for both', () => {
      const shared = text('first');
      writeItem(shared);
      const one = { id: uuidv4(), type: 'default', slots: { main: [{ ref: shared.id }] } };
      const two = { id: uuidv4(), type: 'default', slots: { aside: [{ ref: shared.id }] } };

      expect(writePage(one)).toEqual([]);
      expect(writePage(two)).toEqual([]);
      writeItem({ ...shared, data: { text: 'second' } });

      expect(store.publicSlots('page', one.id)).toEqual({ main: [{ ref: shared.id }] });
      expect(store.publicSlots('page', two.id)).toEqual({ aside: [{ ref: shared.id }] });
      expect(store.getItem(shared.id).data).toEqual({ text: 'second' });
    });

    test('names a reference to an item that is not stored', () => {
      const missing = uuidv4();

      expect(writePage({ id: uuidv4(), type: 'default', slots: { main: [{ ref: missing }] } }))
        .toEqual([{ location: '/slots/main/0/ref', message: `item ${missing} is not stored` }]);
    });

    test('refuses a reference to an embedded item', () => {
      const a = text('a');
      const first = { id: uuidv4(), type: 'default', slots: { main: [a] } };
      writePage(first);

      expect(writePage({ id: uuidv4(), type: 'default', slots: { main: [{ ref: a.id }] } }))
        .toEqual([{ location: '/slots/main/0/ref', message: `item ${a.id} is embedded in page ${first.id} and cannot be referenced` }]);
    });

    test('removes every reference when the item is removed, keeping the other entries in order', () => {
      const [a, b] = [text('a'), text('b')];
      writeItem(a);
      const embedded = text('c');
      const page = { id: uuidv4(), type: 'default', slots: { main: [{ ref: a.id }, embedded, { ref: b.id }] } };
      writeItem(b);
      writePage(page);

      expect(store.removeIndependentItem(a.id)).toEqual({ removed: true });

      expect(store.publicSlots('page', page.id)).toEqual({ main: [{ id: embedded.id }, { ref: b.id }] });
    });

    test('removes the embedded items of a removed independent item', () => {
      const inner = text('inner');
      const columns = { id: uuidv4(), type: 'columns', slots: { left: [inner] } };
      writeItem(columns);

      store.removeIndependentItem(columns.id);

      expect(store.hasItem(inner.id)).toBe(false);
    });
  });

  describe('cycles', () => {
    test('rejects an item that refers to itself', () => {
      const id = uuidv4();
      writeItem({ id, type: 'columns' });

      const { violations } = store.prepareIndependentItem({ id, type: 'columns', slots: { left: [{ ref: id }] } });

      expect(violations).toEqual([{ location: '/slots/left/0/ref', message: `item ${id} would contain itself` }]);
    });

    test('rejects an item that would contain itself through an embedded item', () => {
      const id = uuidv4();
      writeItem({ id, type: 'columns' });
      const inner = { id: uuidv4(), type: 'columns', slots: { right: [{ ref: id }] } };

      const { violations } = store.prepareIndependentItem({ id, type: 'columns', slots: { left: [inner] } });

      expect(violations).toEqual([{ location: '/slots/left/0/slots/right/0/ref', message: `item ${id} would contain itself` }]);
    });

    test('rejects an item that would contain itself through another item', () => {
      const [a, b] = [uuidv4(), uuidv4()];
      writeItem({ id: a, type: 'columns' });
      writeItem({ id: b, type: 'columns', slots: { left: [{ ref: a }] } });

      const { violations } = store.prepareIndependentItem({ id: a, type: 'columns', slots: { left: [{ ref: b }] } });

      expect(violations).toEqual([{ location: '/slots/left/0/ref', message: `item ${b} contains item ${a}, which would then contain itself` }]);
    });

    test('allows the same independent item twice in one tree', () => {
      const shared = text('shared');
      writeItem(shared);

      expect(writeItem({ id: uuidv4(), type: 'columns', slots: { left: [{ ref: shared.id }], right: [{ ref: shared.id }] } }).violations)
        .toEqual([]);
    });
  });
});
