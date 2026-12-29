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
 * Every write is validated completely before anything is changed. Content is read and written
 * through a ContentRepository; this class holds the rules, not the content.
 */
import { isValidUUID } from '../../middleware/utils.js';
import { checkSelectionsInData } from './selections.js';
import { MemoryRepository } from '../storage/memory-repository.js';
import { WriteLock } from '../storage/write-lock.js';
import { missingFileViolations } from '../files/file-references.js';

const RETIRED_ITEM_PROPERTIES = {
  parent: 'parent is no longer supported: the page or item that holds an item states it in its slots',
  attributes: 'attributes is replaced by data',
  content: 'content is replaced by data'
};

export class ContentStore {
  /**
   * @param {import('../types/type-registry.js').TypeRegistry} typeRegistry
   * @param {import('../storage/content-repository.js').ContentRepository} [repository]
   */
  /**
   * @param {TypeRegistry} typeRegistry
   * @param {ContentRepository} [repository]
   * @param {Object} [options]
   * @param {WriteLock} [options.writeLock] - shared by every store on the same repository, so that
   *   writes stay serialised when a new template set brings a new store
   * @param {import('../files/file-store.js').FileStore} [options.files] - managed files documents may refer to
   */
  constructor(typeRegistry, repository = new MemoryRepository(), options = {}) {
    this.typeRegistry = typeRegistry;
    this.repository = repository;
    // Writes to pages and items of this store run one after another
    this.writeLock = options.writeLock || new WriteLock();
    // Managed files that documents may refer to
    this.files = options.files || null;
  }

  /** A violation for every managed file a submitted page or item refers to that the server does not hold. */
  checkFiles(document) {
    return missingFileViolations(document, this.files);
  }

  /* ----------------------------------------------------------------------------------------------
   * Reading
   * -------------------------------------------------------------------------------------------- */

  async hasItem(id) {
    return (await this.repository.getItem(id)) !== null;
  }

  /**
   * The holder of an embedded item, or null for an independent item.
   */
  async holderOf(id) {
    return this.repository.holderOf(id);
  }

  async isIndependent(id) {
    return (await this.hasItem(id)) && !(await this.repository.holderOf(id));
  }

  /**
   * Slot entries of a page or item: { slotName: [{ item: id } | { ref: id }] }.
   */
  async slotsOf(kind, id) {
    return this.repository.slotsOf(kind, id);
  }

  /**
   * An item as stored, with its slots as entries: embedded items by { id }, references by { ref }.
   */
  async getItem(id) {
    const item = await this.repository.getItem(id);
    if (!item) {
      return null;
    }
    return { ...item, slots: await this.publicSlots('item', id) };
  }

  async publicSlots(kind, id) {
    const slots = await this.repository.slotsOf(kind, id);
    return Object.fromEntries(Object.entries(slots).map(([name, entries]) => [
      name,
      entries.map(entry => (entry.item ? { id: entry.item } : { ref: entry.ref }))
    ]));
  }

  async listItems({ independentOnly = false } = {}) {
    const items = await this.repository.listItems({ independentOnly });
    return Promise.all(items.map(async item => ({ ...item, slots: await this.publicSlots('item', item.id) })));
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
   * @returns {Promise<{ violations: Array, plan: Object }>} plan: { slots, embedded: [{ item, slots, holder }] }
   */
  async checkSlots(holder, slots, location = '/slots', context = this.newContext(holder)) {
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
      for (const [index, entry] of entries.entries()) {
        const entryLocation = `${slotLocation}/${index}`;
        if (entry && typeof entry === 'object' && !Array.isArray(entry) && Object.keys(entry).length === 1 && 'ref' in entry) {
          violations.push(...await this.checkReference(entry.ref, entryLocation, context));
          plan.slots[name].push({ ref: entry.ref });
          continue;
        }
        const result = await this.checkItem(entry, entryLocation, context, { embedded: true, holder });
        violations.push(...result.violations);
        if (!result.violations.length) {
          plan.slots[name].push({ item: entry.id });
          plan.embedded.push(...result.plan.embedded);
        }
      }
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
  async checkItem(item, location, context, { embedded, holder } = {}) {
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
        const currentHolder = await this.repository.holderOf(item.id);
        const insideRoot = currentHolder && await this.isWithin(item.id, context.root);
        if (!currentHolder && await this.hasItem(item.id)) {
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

    const slots = await this.checkSlots({ kind: 'item', id: item.id, type: item.type }, item.slots, `${location}/slots`, context);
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

  async checkReference(ref, location, context) {
    if (typeof ref !== 'string' || !isValidUUID(ref)) {
      return [{ location: `${location}/ref`, message: 'ref must be the UUID of an independent item' }];
    }
    if (context.newIndependent && ref === context.newIndependent) {
      return [{ location: `${location}/ref`, message: `item ${ref} would contain itself` }];
    }
    if (!(await this.hasItem(ref))) {
      return [{ location: `${location}/ref`, message: `item ${ref} is not stored` }];
    }
    const holder = await this.repository.holderOf(ref);
    if (holder) {
      return [{ location: `${location}/ref`, message: `item ${ref} is embedded in ${holder.kind} ${holder.id} and cannot be referenced` }];
    }
    if (context.newIndependent && await this.reaches(ref, context.newIndependent)) {
      return [{ location: `${location}/ref`, message: `item ${ref} contains item ${context.newIndependent}, which would then contain itself` }];
    }
    return [];
  }

  /**
   * Whether the stored item `from` contains `target`, at any depth, through embedding or references.
   */
  async reaches(from, target, seen = new Set()) {
    if (from === target) {
      return true;
    }
    if (seen.has(from)) {
      return false;
    }
    seen.add(from);
    for (const entries of Object.values(await this.repository.slotsOf('item', from))) {
      for (const entry of entries) {
        if (await this.reaches(entry.item || entry.ref, target, seen)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Whether an embedded item lies in the subtree of the given holder.
   */
  async isWithin(itemId, root) {
    let holder = await this.repository.holderOf(itemId);
    while (holder) {
      if (holder.kind === root.kind && holder.id === root.id) {
        return true;
      }
      holder = holder.kind === 'item' ? await this.repository.holderOf(holder.id) : null;
    }
    return false;
  }

  /**
   * Checks every stored page and item, embedded ones included, against the type definitions of
   * this store: the type is defined, the data is valid against its schema, and every slot that
   * holds entries is defined. Nothing is changed.
   *
   * @returns {Promise<Array<{ kind: string, id: string, type: string, violations: Array }>>}
   *   one entry per page or item with at least one violation, in storage order
   */
  async compatibilityReport() {
    const report = [];
    const records = [
      ...(await this.repository.listPages()).map(page => ({ kind: 'page', record: page })),
      ...(await this.repository.listItems()).map(item => ({ kind: 'item', record: item }))
    ];
    for (const { kind, record } of records) {
      // A redirect page has no content, so no type to be compatible with
      if (kind === 'page' && record.redirect !== undefined) {
        continue;
      }
      const violations = [];
      // A page without a type is a page of type default, as on writing
      const typeName = kind === 'page' && record.type === undefined ? 'default' : record.type;
      const type = this.typeRegistry.get(kind, typeName);
      if (!type) {
        violations.push({ location: '/type', message: `undefined ${kind} type "${typeName}"` });
      } else {
        const result = this.typeRegistry.validate(kind, typeName, record.data);
        violations.push(...result.violations.map(v => ({
          location: `/data${v.location === '/' ? '' : v.location}`,
          message: v.message
        })));
        if (result.valid) {
          violations.push(...checkSelectionsInData(type, record.data, this.typeRegistry, '/data'));
        }
        const defined = Object.keys(type.slots || {});
        for (const [name, entries] of Object.entries(await this.repository.slotsOf(kind, record.id))) {
          if (entries.length && !defined.includes(name)) {
            violations.push({ location: `/slots/${name}`, message: `slot "${name}" is not defined for ${kind} type "${typeName}"` });
          }
        }
      }
      if (violations.length) {
        report.push({ kind, id: record.id, type: record.type, violations });
      }
    }
    return report;
  }

  /* ----------------------------------------------------------------------------------------------
   * Writing
   * -------------------------------------------------------------------------------------------- */

  /**
   * Validates the slots of a page. Returns { violations, plan }; the plan is stored with the page.
   */
  async preparePageSlots(page) {
    return this.checkSlots({ kind: 'page', id: page.id, type: page.type }, page.slots);
  }

  /**
   * Validates an independent item written through the item endpoints.
   * Returns { violations, conflict, plan }. A conflict (status 409) names the holder of an embedded item.
   */
  async prepareIndependentItem(item) {
    const holder = item && item.id ? await this.repository.holderOf(item.id) : null;
    if (holder) {
      return { violations: [], conflict: { holder }, plan: null };
    }
    const context = this.newContext({ kind: 'item', id: item && item.id });
    context.newIndependent = item && item.id;
    if (item && item.id) {
      context.ids.add(item.id);
    }
    const result = await this.checkItem(item, '', context, { embedded: false });
    return { violations: result.violations, conflict: null, plan: result.plan };
  }

  /**
   * Stores a prepared independent item, replacing an earlier version and its embedded subtree.
   */
  async applyIndependentItem(plan, publication = null) {
    await this.repository.replaceIndependentItem({ item: plan.item, slots: plan.slots, embedded: plan.embedded }, publication);
  }

  /**
   * Removes an independent item, its embedded subtree and every reference to it.
   * Returns { removed: boolean, conflict?: { holder } }.
   */
  async removeIndependentItem(id) {
    return this.repository.removeIndependentItem(id);
  }
}

export default ContentStore;
