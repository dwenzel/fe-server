/**
 * Content store: items and the slots of pages and items.
 *
 * A slot is an ordered list of entries. In a submitted document an entry is either
 *   - an embedded item: a complete item document ({ id, type, data, slots }), or
 *   - a reference to an independent item: { "ref": "<item id>" }.
 *
 * Embedded items are stored flat, each with the holder (page or item) whose slot contains it.
 * They are replaced when the holder is written again and removed with the holder.
 * Independent items are written through the item endpoints and only removed explicitly;
 * removing one removes every reference to it.
 *
 * Every write is validated completely before anything is changed.
 */
import { isValidUUID } from '../../middleware/utils.js';
import { checkSelectionsInData } from './selections.js';

const RETIRED_ITEM_PROPERTIES = {
  parent: 'parent is no longer supported: the page or item that holds an item states it in its slots',
  attributes: 'attributes is replaced by data',
  content: 'content is replaced by data'
};

const holderKey = (kind, id) => `${kind}:${id}`;

export class ContentStore {
  /**
   * @param {import('../types/type-registry.js').TypeRegistry} typeRegistry
   */
  constructor(typeRegistry) {
    this.typeRegistry = typeRegistry;
    // id -> { id, type, data, name? }
    this.items = new Map();
    // item id -> { kind, id } of the holder, for embedded items only
    this.holders = new Map();
    // holder key -> { slotName: [{ item: id } | { ref: id }] }
    this.slots = new Map();
  }

  /* ----------------------------------------------------------------------------------------------
   * Reading
   * -------------------------------------------------------------------------------------------- */

  hasItem(id) {
    return this.items.has(id);
  }

  /**
   * The holder of an embedded item, or null for an independent item.
   */
  holderOf(id) {
    return this.holders.get(id) || null;
  }

  isIndependent(id) {
    return this.items.has(id) && !this.holders.has(id);
  }

  /**
   * Slot entries of a page or item: { slotName: [{ item: id } | { ref: id }] }.
   */
  slotsOf(kind, id) {
    return this.slots.get(holderKey(kind, id)) || {};
  }

  /**
   * An item as stored, with its slots as entries: embedded items by { id }, references by { ref }.
   */
  getItem(id) {
    const item = this.items.get(id);
    if (!item) {
      return null;
    }
    return { ...item, slots: this.publicSlots('item', id) };
  }

  publicSlots(kind, id) {
    const slots = this.slotsOf(kind, id);
    return Object.fromEntries(Object.entries(slots).map(([name, entries]) => [
      name,
      entries.map(entry => (entry.item ? { id: entry.item } : { ref: entry.ref }))
    ]));
  }

  listItems({ independentOnly = false } = {}) {
    return Array.from(this.items.keys())
      .filter(id => !independentOnly || !this.holders.has(id))
      .map(id => this.getItem(id));
  }

  /* ----------------------------------------------------------------------------------------------
   * Validation
   * -------------------------------------------------------------------------------------------- */

  /**
   * Validates the slots of a holder of the given type, recursively, without changing anything.
   *
   * @param {Object} holder - { kind: 'page'|'item', id, type }
   * @param {*} slots - submitted slots
   * @param {string} location - location prefix for violations
   * @returns {{ violations: Array, plan: Object }} plan: { slots, embedded: [{ item, slots, holder }] }
   */
  checkSlots(holder, slots, location = '/slots', context = this.newContext(holder)) {
    const violations = [];
    const plan = { slots: {}, embedded: [] };
    if (slots === undefined) {
      return { violations, plan };
    }
    if (!slots || typeof slots !== 'object' || Array.isArray(slots)) {
      violations.push({ location, message: 'slots must be an object with one list per slot name' });
      return { violations, plan };
    }

    const type = this.typeRegistry.get(holder.kind, holder.type);
    const defined = type ? Object.keys(type.slots || {}) : [];

    for (const [name, entries] of Object.entries(slots)) {
      const slotLocation = `${location}/${name}`;
      if (!defined.includes(name)) {
        violations.push({
          location: slotLocation,
          message: defined.length
            ? `slot "${name}" is not defined for ${holder.kind} type "${holder.type}"; defined slots: ${defined.join(', ')}`
            : `${holder.kind} type "${holder.type}" defines no slots`
        });
        continue;
      }
      if (!Array.isArray(entries)) {
        violations.push({ location: slotLocation, message: 'a slot must be a list of entries' });
        continue;
      }
      plan.slots[name] = [];
      entries.forEach((entry, index) => {
        const entryLocation = `${slotLocation}/${index}`;
        if (entry && typeof entry === 'object' && !Array.isArray(entry) && Object.keys(entry).length === 1 && 'ref' in entry) {
          violations.push(...this.checkReference(entry.ref, entryLocation, context));
          plan.slots[name].push({ ref: entry.ref });
          return;
        }
        const result = this.checkItem(entry, entryLocation, context, { embedded: true, holder });
        violations.push(...result.violations);
        if (!result.violations.length) {
          plan.slots[name].push({ item: entry.id });
          plan.embedded.push(...result.plan.embedded);
        }
      });
    }
    return { violations, plan };
  }

  newContext(root) {
    // ids submitted in this write, and the root whose subtree is being replaced
    return { root, ids: new Set(), newIndependent: null };
  }

  /**
   * Validates an item document. For an embedded item the holder is given; the plan then contains
   * the item and its own embedded items.
   */
  checkItem(item, location, context, { embedded, holder } = {}) {
    const violations = [];
    const plan = { embedded: [] };
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      violations.push({ location, message: 'an item must be an object' });
      return { violations, plan };
    }

    if (!item.id) {
      violations.push({ location: `${location}/id`, message: 'id is required' });
    } else if (!isValidUUID(item.id)) {
      violations.push({ location: `${location}/id`, message: 'id must be a UUID' });
    }
    if (!item.type) {
      violations.push({ location: `${location}/type`, message: 'type is required' });
    }
    for (const [property, message] of Object.entries(RETIRED_ITEM_PROPERTIES)) {
      if (item[property] !== undefined) {
        violations.push({ location: `${location}/${property}`, message });
      }
    }
    if (item.data !== undefined && (!item.data || typeof item.data !== 'object' || Array.isArray(item.data))) {
      violations.push({ location: `${location}/data`, message: 'data must be an object' });
    }
    if (violations.length) {
      return { violations, plan };
    }

    if (embedded) {
      if (context.ids.has(item.id)) {
        violations.push({ location: `${location}/id`, message: `item ${item.id} occurs more than once` });
      } else {
        context.ids.add(item.id);
        const currentHolder = this.holders.get(item.id);
        const insideRoot = currentHolder && this.isWithin(item.id, context.root);
        if (this.items.has(item.id) && !currentHolder) {
          violations.push({ location: `${location}/id`, message: `item ${item.id} is an independent item; refer to it with { "ref": "${item.id}" }` });
        } else if (currentHolder && !insideRoot) {
          violations.push({ location: `${location}/id`, message: `item ${item.id} is embedded in ${currentHolder.kind} ${currentHolder.id}` });
        }
      }
    }

    if (!this.typeRegistry.has('item', item.type)) {
      violations.push({ location: `${location}/type`, message: `undefined item type "${item.type}"` });
      return { violations, plan };
    }
    const result = this.typeRegistry.validate('item', item.type, item.data);
    violations.push(...result.violations.map(v => ({
      location: `${location}/data${v.location === '/' ? '' : v.location}`,
      message: v.message
    })));
    if (result.valid) {
      violations.push(...checkSelectionsInData(this.typeRegistry.get('item', item.type), item.data, this.typeRegistry, `${location}/data`));
    }

    const slots = this.checkSlots({ kind: 'item', id: item.id, type: item.type }, item.slots, `${location}/slots`, context);
    violations.push(...slots.violations);

    if (!violations.length) {
      const record = { id: item.id, type: item.type, data: item.data === undefined ? {} : item.data };
      if (item.name !== undefined) {
        record.name = item.name;
      }
      if (embedded) {
        plan.embedded.push({ item: record, slots: slots.plan.slots, holder: { kind: holder.kind, id: holder.id } });
      }
      plan.embedded.push(...slots.plan.embedded);
      plan.slots = slots.plan.slots;
      plan.item = record;
    }
    return { violations, plan };
  }

  checkReference(ref, location, context) {
    if (typeof ref !== 'string' || !isValidUUID(ref)) {
      return [{ location: `${location}/ref`, message: 'ref must be the UUID of an independent item' }];
    }
    if (context.newIndependent && ref === context.newIndependent) {
      return [{ location: `${location}/ref`, message: `item ${ref} would contain itself` }];
    }
    if (!this.items.has(ref)) {
      return [{ location: `${location}/ref`, message: `item ${ref} is not stored` }];
    }
    if (this.holders.has(ref)) {
      return [{ location: `${location}/ref`, message: `item ${ref} is embedded in ${this.holders.get(ref).kind} ${this.holders.get(ref).id} and cannot be referenced` }];
    }
    if (context.newIndependent && this.reaches(ref, context.newIndependent)) {
      return [{ location: `${location}/ref`, message: `item ${ref} contains item ${context.newIndependent}, which would then contain itself` }];
    }
    return [];
  }

  /**
   * Whether the stored item `from` contains `target`, at any depth, through embedding or references.
   */
  reaches(from, target, seen = new Set()) {
    if (from === target) {
      return true;
    }
    if (seen.has(from)) {
      return false;
    }
    seen.add(from);
    for (const entries of Object.values(this.slotsOf('item', from))) {
      for (const entry of entries) {
        if (this.reaches(entry.item || entry.ref, target, seen)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Whether an embedded item lies in the subtree of the given holder.
   */
  isWithin(itemId, root) {
    let holder = this.holders.get(itemId);
    while (holder) {
      if (holder.kind === root.kind && holder.id === root.id) {
        return true;
      }
      holder = holder.kind === 'item' ? this.holders.get(holder.id) : null;
    }
    return false;
  }

  /* ----------------------------------------------------------------------------------------------
   * Writing
   * -------------------------------------------------------------------------------------------- */

  /**
   * Validates the slots of a page. Returns { violations, plan }; apply the plan with applySlots.
   */
  preparePageSlots(page) {
    return this.checkSlots({ kind: 'page', id: page.id, type: page.type }, page.slots);
  }

  /**
   * Validates an independent item written through the item endpoints.
   * Returns { violations, conflict, plan }. A conflict (status 409) names the holder of an embedded item.
   */
  prepareIndependentItem(item) {
    if (item && item.id && this.holders.has(item.id)) {
      const holder = this.holders.get(item.id);
      return { violations: [], conflict: { holder }, plan: null };
    }
    const context = this.newContext({ kind: 'item', id: item && item.id });
    context.newIndependent = item && item.id;
    if (item && item.id) {
      context.ids.add(item.id);
    }
    const result = this.checkItem(item, '', context, { embedded: false });
    // checkItem reports top-level locations relative to the item; strip the empty prefix
    return { violations: result.violations, conflict: null, plan: result.plan };
  }

  /**
   * Replaces the slots of a holder and its embedded subtree with a prepared plan.
   */
  applySlots(kind, id, plan) {
    this.removeEmbedded(kind, id);
    if (Object.keys(plan.slots).length) {
      this.slots.set(holderKey(kind, id), plan.slots);
    } else {
      this.slots.delete(holderKey(kind, id));
    }
    for (const { item, slots, holder } of plan.embedded) {
      this.items.set(item.id, item);
      this.holders.set(item.id, holder);
      if (Object.keys(slots).length) {
        this.slots.set(holderKey('item', item.id), slots);
      }
    }
  }

  /**
   * Stores a prepared independent item, replacing an earlier version and its embedded subtree.
   */
  applyIndependentItem(plan) {
    this.items.set(plan.item.id, plan.item);
    this.holders.delete(plan.item.id);
    this.applySlots('item', plan.item.id, { slots: plan.slots, embedded: plan.embedded });
  }

  /**
   * Removes the embedded subtree and the slots of a holder.
   */
  removeEmbedded(kind, id) {
    const slots = this.slotsOf(kind, id);
    for (const entries of Object.values(slots)) {
      for (const entry of entries) {
        if (entry.item) {
          this.removeEmbedded('item', entry.item);
          this.items.delete(entry.item);
          this.holders.delete(entry.item);
        }
      }
    }
    this.slots.delete(holderKey(kind, id));
  }

  /**
   * Removes an independent item, its embedded subtree and every reference to it.
   * Returns { removed: boolean, conflict?: { holder } }.
   */
  removeIndependentItem(id) {
    if (this.holders.has(id)) {
      return { removed: false, conflict: { holder: this.holders.get(id) } };
    }
    if (!this.items.has(id)) {
      return { removed: false };
    }
    this.removeEmbedded('item', id);
    this.items.delete(id);
    for (const [key, slots] of this.slots.entries()) {
      for (const name of Object.keys(slots)) {
        slots[name] = slots[name].filter(entry => entry.ref !== id);
      }
      this.slots.set(key, slots);
    }
    return { removed: true };
  }

  /**
   * Removes a page's slots and embedded subtree.
   */
  removePage(id) {
    this.removeEmbedded('page', id);
  }
}

export default ContentStore;
