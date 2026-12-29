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

  const writePage = async (page) => {
    const result = await store.preparePageSlots(page);
    if (!result.violations.length) {
      await store.repository.replacePage({ id: page.id, type: page.type }, result.plan);
    }
    return result.violations;
  };

  const writeItem = async (item) => {
    const result = await store.prepareIndependentItem(item);
    if (!result.violations.length && !result.conflict) {
      await store.applyIndependentItem(result.plan);
    }
    return result;
  };

  beforeEach(async () => {
    store = new ContentStore(registry);
  });

  describe('item validation', () => {
    test('names an undefined type', async () => {
      const { violations } = await store.prepareIndependentItem({ id: uuidv4(), type: 'unknown', data: {} });

      expect(violations).toEqual([{ location: '/type', message: 'undefined item type "unknown"' }]);
    });

    test('requires id and type and a UUID as id', async () => {
      expect((await store.prepareIndependentItem({ type: 'text' })).violations).toEqual([{ location: '/id', message: 'id is required' }]);
      expect((await store.prepareIndependentItem({ id: 'abc', type: 'text' })).violations).toEqual([{ location: '/id', message: 'id must be a UUID' }]);
      expect((await store.prepareIndependentItem({ id: uuidv4() })).violations).toEqual([{ location: '/type', message: 'type is required' }]);
    });

    test('lists a missing required property with its location', async () => {
      const { violations } = await store.prepareIndependentItem({ id: uuidv4(), type: 'teaser', data: { link: {} } });

      expect(violations).toEqual([{ location: '/data/headline', message: "must have required property 'headline'" }]);
    });

    test('validates an empty object when data is missing', async () => {
      expect((await store.prepareIndependentItem({ id: uuidv4(), type: 'text' })).violations)
        .toEqual([{ location: '/data/text', message: "must have required property 'text'" }]);
      expect((await store.prepareIndependentItem({ id: uuidv4(), type: 'columns' })).violations).toEqual([]);
    });

    test('stores nested data unchanged', async () => {
      const item = { id: uuidv4(), type: 'teaser', data: { headline: 'Hello', link: { href: '/about' } } };

      expect((await writeItem(item)).violations).toEqual([]);
      expect(await store.getItem(item.id)).toEqual({ ...item, slots: {} });
    });

    test('rejects the retired properties parent, attributes and content', async () => {
      const { violations } = await store.prepareIndependentItem({
        id: uuidv4(), type: 'text', data: { text: 'x' }, parent: uuidv4(), attributes: {}, content: 'x'
      });

      expect(violations.map(v => v.location)).toEqual(['/parent', '/attributes', '/content']);
    });
  });

  describe('slots', () => {
    test('stores two columns with embedded items in the submitted order', async () => {
      const [a, b, c] = [text('a'), text('b'), text('c')];
      const columns = { id: uuidv4(), type: 'columns', slots: { left: [a, b], right: [c] } };

      expect((await writeItem(columns)).violations).toEqual([]);
      expect((await store.getItem(columns.id)).slots).toEqual({ left: [{ id: a.id }, { id: b.id }], right: [{ id: c.id }] });
      expect(await store.getItem(a.id)).toEqual({ ...a, slots: {} });
      expect(await store.holderOf(a.id)).toEqual({ kind: 'item', id: columns.id });
    });

    test('names the defined slots when a slot is not defined', async () => {
      const { violations } = await store.prepareIndependentItem({ id: uuidv4(), type: 'columns', slots: { middle: [] } });

      expect(violations).toEqual([{
        location: '/slots/middle',
        message: 'slot "middle" is not defined for item type "columns"; defined slots: left, right'
      }]);
    });

    test('rejects an invalid embedded item with its location', async () => {
      const { violations } = await store.prepareIndependentItem({
        id: uuidv4(), type: 'columns', slots: { left: [text('ok'), { id: uuidv4(), type: 'text', data: {} }] }
      });

      expect(violations).toEqual([{ location: '/slots/left/1/data/text', message: "must have required property 'text'" }]);
    });

    test('validates the slots of embedded items recursively', async () => {
      const inner = { id: uuidv4(), type: 'columns', slots: { left: [{ id: uuidv4(), type: 'unknown' }] } };
      const { violations } = await store.prepareIndependentItem({ id: uuidv4(), type: 'columns', slots: { right: [inner] } });

      expect(violations).toEqual([{ location: '/slots/right/0/slots/left/0/type', message: 'undefined item type "unknown"' }]);
    });

    test('rejects the same embedded id twice in one write', async () => {
      const a = text('a');
      const { violations } = await store.prepareIndependentItem({ id: uuidv4(), type: 'columns', slots: { left: [a], right: [a] } });

      expect(violations).toEqual([{ location: '/slots/right/0/id', message: `item ${a.id} occurs more than once` }]);
    });

    test('reorders entries without changing them', async () => {
      const [a, b] = [text('a'), text('b')];
      const page = { id: uuidv4(), type: 'default', slots: { main: [a, b] } };
      await writePage(page);

      expect(await writePage({ ...page, slots: { main: [b, a] } })).toEqual([]);
      expect(await store.publicSlots('page', page.id)).toEqual({ main: [{ id: b.id }, { id: a.id }] });
      expect(await store.getItem(a.id)).toEqual({ ...a, slots: {} });
    });
  });

  describe('embedded items', () => {
    test('removes an embedded item that the parent no longer contains', async () => {
      const [a, b, c] = [text('a'), text('b'), text('c')];
      const page = { id: uuidv4(), type: 'default', slots: { main: [a, b, c] } };
      await writePage(page);

      await writePage({ ...page, slots: { main: [a, b] } });

      expect(await store.hasItem(c.id)).toBe(false);
      expect(await store.hasItem(a.id)).toBe(true);
    });

    test('removes nested embedded items with the page', async () => {
      const [x, y] = [text('x'), text('y')];
      const columns = { id: uuidv4(), type: 'columns', slots: { left: [x], right: [y] } };
      const page = { id: uuidv4(), type: 'default', slots: { main: [columns] } };
      await writePage(page);

      await store.repository.removePage(page.id);

      expect(await Promise.all([columns.id, x.id, y.id].map(id => store.hasItem(id)))).toEqual([false, false, false]);
    });

    test('answers a direct write or removal with a conflict that names the holder', async () => {
      const a = text('a');
      const page = { id: uuidv4(), type: 'default', slots: { main: [a] } };
      await writePage(page);

      expect((await store.prepareIndependentItem({ ...a, data: { text: 'changed' } })).conflict)
        .toEqual({ holder: { kind: 'page', id: page.id } });
      expect(await store.removeIndependentItem(a.id)).toEqual({ removed: false, conflict: { holder: { kind: 'page', id: page.id } } });
      expect((await store.getItem(a.id)).data).toEqual({ text: 'a' });
    });

    test('refuses an item embedded in another page', async () => {
      const a = text('a');
      const first = { id: uuidv4(), type: 'default', slots: { main: [a] } };
      await writePage(first);

      expect(await writePage({ id: uuidv4(), type: 'default', slots: { main: [a] } }))
        .toEqual([{ location: '/slots/main/0/id', message: `item ${a.id} is embedded in page ${first.id}` }]);
    });

    test('refuses to embed an independent item', async () => {
      const a = text('a');
      await writeItem(a);

      expect(await writePage({ id: uuidv4(), type: 'default', slots: { main: [a] } }))
        .toEqual([{ location: '/slots/main/0/id', message: `item ${a.id} is an independent item; refer to it with { "ref": "${a.id}" }` }]);
    });

    test('a page type without the slot rejects the whole write and keeps the stored state', async () => {
      const a = text('a');
      const page = { id: uuidv4(), type: 'default', slots: { main: [a] } };
      await writePage(page);

      const violations = await writePage({ ...page, slots: { main: [text('b')], footer: [] } });

      expect(violations.map(v => v.location)).toEqual(['/slots/footer']);
      expect(await store.publicSlots('page', page.id)).toEqual({ main: [{ id: a.id }] });
    });
  });

  describe('independent items and references', () => {
    test('stores an item that no page refers to', async () => {
      const a = text('a');

      expect((await writeItem(a)).violations).toEqual([]);
      expect(await store.isIndependent(a.id)).toBe(true);
    });

    test('lets two pages refer to one item and replaces it for both', async () => {
      const shared = text('first');
      await writeItem(shared);
      const one = { id: uuidv4(), type: 'default', slots: { main: [{ ref: shared.id }] } };
      const two = { id: uuidv4(), type: 'default', slots: { aside: [{ ref: shared.id }] } };

      expect(await writePage(one)).toEqual([]);
      expect(await writePage(two)).toEqual([]);
      await writeItem({ ...shared, data: { text: 'second' } });

      expect(await store.publicSlots('page', one.id)).toEqual({ main: [{ ref: shared.id }] });
      expect(await store.publicSlots('page', two.id)).toEqual({ aside: [{ ref: shared.id }] });
      expect((await store.getItem(shared.id)).data).toEqual({ text: 'second' });
    });

    test('names a reference to an item that is not stored', async () => {
      const missing = uuidv4();

      expect(await writePage({ id: uuidv4(), type: 'default', slots: { main: [{ ref: missing }] } }))
        .toEqual([{ location: '/slots/main/0/ref', message: `item ${missing} is not stored` }]);
    });

    test('refuses a reference to an embedded item', async () => {
      const a = text('a');
      const first = { id: uuidv4(), type: 'default', slots: { main: [a] } };
      await writePage(first);

      expect(await writePage({ id: uuidv4(), type: 'default', slots: { main: [{ ref: a.id }] } }))
        .toEqual([{ location: '/slots/main/0/ref', message: `item ${a.id} is embedded in page ${first.id} and cannot be referenced` }]);
    });

    test('removes every reference when the item is removed, keeping the other entries in order', async () => {
      const [a, b] = [text('a'), text('b')];
      await writeItem(a);
      const embedded = text('c');
      const page = { id: uuidv4(), type: 'default', slots: { main: [{ ref: a.id }, embedded, { ref: b.id }] } };
      await writeItem(b);
      await writePage(page);

      expect(await store.removeIndependentItem(a.id)).toEqual({ removed: true });

      expect(await store.publicSlots('page', page.id)).toEqual({ main: [{ id: embedded.id }, { ref: b.id }] });
    });

    test('removes the embedded items of a removed independent item', async () => {
      const inner = text('inner');
      const columns = { id: uuidv4(), type: 'columns', slots: { left: [inner] } };
      await writeItem(columns);

      await store.removeIndependentItem(columns.id);

      expect(await store.hasItem(inner.id)).toBe(false);
    });
  });

  describe('cycles', () => {
    test('rejects an item that refers to itself', async () => {
      const id = uuidv4();
      await writeItem({ id, type: 'columns' });

      const { violations } = await store.prepareIndependentItem({ id, type: 'columns', slots: { left: [{ ref: id }] } });

      expect(violations).toEqual([{ location: '/slots/left/0/ref', message: `item ${id} would contain itself` }]);
    });

    test('rejects an item that would contain itself through an embedded item', async () => {
      const id = uuidv4();
      await writeItem({ id, type: 'columns' });
      const inner = { id: uuidv4(), type: 'columns', slots: { right: [{ ref: id }] } };

      const { violations } = await store.prepareIndependentItem({ id, type: 'columns', slots: { left: [inner] } });

      expect(violations).toEqual([{ location: '/slots/left/0/slots/right/0/ref', message: `item ${id} would contain itself` }]);
    });

    test('rejects an item that would contain itself through another item', async () => {
      const [a, b] = [uuidv4(), uuidv4()];
      await writeItem({ id: a, type: 'columns' });
      await writeItem({ id: b, type: 'columns', slots: { left: [{ ref: a }] } });

      const { violations } = await store.prepareIndependentItem({ id: a, type: 'columns', slots: { left: [{ ref: b }] } });

      expect(violations).toEqual([{ location: '/slots/left/0/ref', message: `item ${b} contains item ${a}, which would then contain itself` }]);
    });

    test('allows the same independent item twice in one tree', async () => {
      const shared = text('shared');
      await writeItem(shared);

      expect((await writeItem({ id: uuidv4(), type: 'columns', slots: { left: [{ ref: shared.id }], right: [{ ref: shared.id }] } })).violations)
        .toEqual([]);
    });
  });

  describe('compatibility with another set of type definitions', () => {
    test('lists the stored items that lack a property the new schema requires', async () => {
      const kept = uuidv4();
      const affected = uuidv4();
      const pageId = uuidv4();
      expect((await writeItem({ id: kept, type: 'teaser', data: { headline: 'Kept', subline: 'yes' } })).violations).toEqual([]);
      expect((await writeItem({ id: affected, type: 'teaser', data: { headline: 'Affected' } })).violations).toEqual([]);
      expect(await writePage({ id: pageId, type: 'default', slots: { main: [text('embedded', uuidv4())] } })).toEqual([]);

      const changed = new TypeRegistry([
        { name: 'default', kind: 'page', slots: { main: {} } },
        { name: 'text', kind: 'item', schema: { type: 'object', properties: { text: { type: 'string' } } } },
        {
          name: 'teaser',
          kind: 'item',
          schema: { type: 'object', required: ['headline', 'subline'], properties: { headline: { type: 'string' }, subline: { type: 'string' } } }
        }
      ]);
      const report = await new ContentStore(changed, store.repository).compatibilityReport();

      expect(report).toEqual([
        { kind: 'item', id: affected, type: 'teaser', violations: [{ location: '/data/subline', message: expect.any(String) }] }
      ]);
    });

    test('lists undefined types and slots that hold entries but are no longer defined', async () => {
      const pageId = uuidv4();
      const holder = uuidv4();
      expect(await writePage({ id: pageId, type: 'default', slots: { main: [], aside: [text('aside')] } })).toEqual([]);
      expect((await writeItem({ id: holder, type: 'columns', slots: { left: [text('left')] } })).violations).toEqual([]);

      const reduced = new TypeRegistry([
        { name: 'default', kind: 'page', slots: { main: {} } },
        { name: 'text', kind: 'item' }
      ]);
      const report = await new ContentStore(reduced, store.repository).compatibilityReport();

      expect(report).toEqual([
        { kind: 'page', id: pageId, type: 'default', violations: [{ location: '/slots/aside', message: 'slot "aside" is not defined for page type "default"' }] },
        { kind: 'item', id: holder, type: 'columns', violations: [{ location: '/type', message: 'undefined item type "columns"' }] }
      ]);
    });

    test('counts a page without a type as a page of type default, as writing does', async () => {
      const untyped = uuidv4();
      // stored without a type, as an older server version or a direct write may leave it
      await store.repository.replacePage({ id: untyped, name: 'Untyped' }, { slots: {}, embedded: [] });

      expect(await store.compatibilityReport()).toEqual([]);
    });

    test('leaves out redirect pages, which have no content to be compatible', async () => {
      await store.repository.replacePage({ id: uuidv4(), name: 'Careers', redirect: { firstChild: true } }, { slots: {}, embedded: [] });
      const strict = new TypeRegistry([{ name: 'default', kind: 'page', schema: { type: 'object', required: ['title'] } }]);

      expect(await new ContentStore(strict, store.repository).compatibilityReport()).toEqual([]);
    });

    test('reports nothing for content that is valid against the definitions', async () => {
      expect(await writePage({ id: uuidv4(), type: 'default', slots: { main: [text('a')] } })).toEqual([]);

      expect(await store.compatibilityReport()).toEqual([]);
    });
  });
});
