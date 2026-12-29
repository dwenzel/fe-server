/**
 * Content repository held in memory. Content is lost when the process stops.
 *
 * Documents are copied on the way in and out, so that callers cannot change stored content by
 * changing an object they handed over or received, as with a database.
 */
import { ContentRepository } from './content-repository.js';
import { applySelection } from '../content/selections.js';

const holderKey = (kind, id) => `${kind}:${id}`;
const sharedKey = (name, locale) => JSON.stringify([name, locale ?? null]);
const compareShared = (a, b) => a.name.localeCompare(b.name) || (a.locale || '').localeCompare(b.locale || '');
const copy = value => (value === undefined || value === null ? value : structuredClone(value));

export class MemoryRepository extends ContentRepository {
  constructor() {
    super();
    this.reset();
  }

  reset() {
    // id -> page document
    this.pages = new Map();
    // id -> item record
    this.items = new Map();
    // item id -> holder, for embedded items only
    this.holders = new Map();
    // holder key -> slot entries
    this.slots = new Map();
    // name and locale -> shared document
    this.shared = new Map();
    // holder key -> { publishedAt, fingerprint }, for pages and independent items
    this.publications = new Map();
  }

  /* Pages ------------------------------------------------------------------------------------- */

  async getPage(id) {
    return copy(this.pages.get(id)) || null;
  }

  async hasPage(id) {
    return this.pages.has(id);
  }

  async listPages() {
    return Array.from(this.pages.values(), copy);
  }

  async rootPage() {
    return copy(Array.from(this.pages.values()).find(page => page.isRoot === true)) || null;
  }

  async childrenOf(id) {
    return Array.from(this.pages.values()).filter(page => page.parent === id).map(copy);
  }

  async resolvePath(segments) {
    const { page, complete } = await this.resolveNearest(segments);
    return complete ? page : null;
  }

  async resolveNearest(segments) {
    let current = Array.from(this.pages.values()).find(page => page.isRoot === true);
    if (!current) {
      return { page: null, complete: false, matched: 0 };
    }
    for (const [matched, segment] of segments.entries()) {
      const parentId = current.id;
      const next = Array.from(this.pages.values()).find(page => page.parent === parentId && page.slug === segment);
      if (!next) {
        return { page: copy(current), complete: false, matched };
      }
      current = next;
    }
    return { page: copy(current), complete: true, matched: segments.length };
  }

  async replacePage(page, slotsPlan, publication = null) {
    const document = copy(page);
    delete document.slots;
    if (slotsPlan) {
      this.applySlots('page', page.id, copy(slotsPlan));
    }
    this.pages.set(page.id, document);
    this.recordPublication('page', page.id, publication);
  }

  async removePage(id) {
    if (!this.pages.has(id)) {
      return false;
    }
    this.removeEmbedded('page', id);
    this.pages.delete(id);
    this.publications.delete(holderKey('page', id));
    return true;
  }

  /* Items ------------------------------------------------------------------------------------- */

  async getItem(id) {
    return copy(this.items.get(id)) || null;
  }

  async holderOf(id) {
    return copy(this.holders.get(id)) || null;
  }

  async slotsOf(kind, id) {
    return copy(this.slots.get(holderKey(kind, id))) || {};
  }

  async listItems({ independentOnly = false } = {}) {
    return Array.from(this.items.values())
      .filter(item => !independentOnly || !this.holders.has(item.id))
      .map(copy);
  }

  async replaceIndependentItem(plan, publication = null) {
    const { item, slots, embedded } = copy(plan);
    this.items.set(item.id, item);
    this.holders.delete(item.id);
    this.applySlots('item', item.id, { slots, embedded });
    this.recordPublication('item', item.id, publication);
  }

  async removeIndependentItem(id) {
    if (this.holders.has(id)) {
      return { removed: false, conflict: { holder: copy(this.holders.get(id)) } };
    }
    if (!this.items.has(id)) {
      return { removed: false };
    }
    this.removeEmbedded('item', id);
    this.items.delete(id);
    this.publications.delete(holderKey('item', id));
    for (const slots of this.slots.values()) {
      for (const name of Object.keys(slots)) {
        slots[name] = slots[name].filter(entry => entry.ref !== id);
      }
    }
    return { removed: true };
  }

  /* Selections -------------------------------------------------------------------------------- */

  async selectItems(selection, types) {
    const candidates = Array.from(this.items.values())
      .filter(item => !this.holders.has(item.id) && types.includes(item.type));
    const result = applySelection(selection, candidates);
    return { total: result.total, entries: result.entries.map(copy) };
  }

  async selectPages(selection, types, _plainKinds, { exclude, locale } = {}) {
    const candidates = Array.from(this.pages.values())
      .filter(page => types.includes(page.type === undefined ? 'default' : page.type))
      .filter(page => exclude === undefined || page.id !== exclude)
      .filter(page => locale === undefined || this.effectiveLocaleOf(page) === locale)
      .filter(page => selection.below === undefined || this.isBelow(page.id, selection.below));
    const result = applySelection(selection, candidates);
    return { total: result.total, entries: result.entries.map(copy) };
  }

  /* Shared documents -------------------------------------------------------------------------- */

  async getShared(name, locale) {
    const entry = this.shared.get(sharedKey(name, locale));
    return entry ? copy(entry.document) : null;
  }

  async putShared(name, locale, document) {
    const key = sharedKey(name, locale);
    const created = !this.shared.has(key);
    this.shared.set(key, { name, locale: locale ?? null, document: copy(document) });
    return created;
  }

  async removeShared(name, locale) {
    return this.shared.delete(sharedKey(name, locale));
  }

  async listShared() {
    return [...this.shared.values()]
      .map(({ name, locale }) => (locale === null ? { name } : { name, locale }))
      .sort(compareShared);
  }

  /* Publication status ------------------------------------------------------------------------ */

  async listPublications() {
    const status = kind => id => ({ id, publishedAt: null, fingerprint: null, ...this.publications.get(holderKey(kind, id)) });
    return {
      pages: [...this.pages.keys()].map(status('page')),
      items: [...this.items.keys()].filter(id => !this.holders.has(id)).map(status('item'))
    };
  }

  /** Records the publication of a page or independent item, or forgets an earlier one. */
  recordPublication(kind, id, publication) {
    if (publication) {
      this.publications.set(holderKey(kind, id), { publishedAt: publication.publishedAt, fingerprint: publication.fingerprint });
    } else {
      this.publications.delete(holderKey(kind, id));
    }
  }

  /* Housekeeping ------------------------------------------------------------------------------ */

  async clear() {
    this.reset();
  }

  /* Internals --------------------------------------------------------------------------------- */

  /** The locale of a page, or of its nearest ancestor that has one; safe against cycles. */
  effectiveLocaleOf(page) {
    const seen = new Set();
    let current = page;
    while (current && !seen.has(current.id)) {
      if (current.locale !== undefined) {
        return current.locale;
      }
      seen.add(current.id);
      current = current.parent ? this.pages.get(current.parent) : undefined;
    }
    return undefined;
  }

  /** Whether a page lies below another page, at any depth; safe against cycles. */
  isBelow(id, ancestorId) {
    const seen = new Set([id]);
    let page = this.pages.get(id);
    while (page && page.parent && !seen.has(page.parent)) {
      if (page.parent === ancestorId) {
        return true;
      }
      seen.add(page.parent);
      page = this.pages.get(page.parent);
    }
    return false;
  }

  /** Replaces the slots of a holder and its embedded subtree with a plan. */
  applySlots(kind, id, plan) {
    this.removeEmbedded(kind, id);
    if (Object.keys(plan.slots).length) {
      this.slots.set(holderKey(kind, id), plan.slots);
    }
    for (const { item, slots, holder } of plan.embedded) {
      this.items.set(item.id, item);
      this.holders.set(item.id, holder);
      if (Object.keys(slots).length) {
        this.slots.set(holderKey('item', item.id), slots);
      }
    }
  }

  /** Removes the embedded subtree and the slots of a holder. */
  removeEmbedded(kind, id) {
    const slots = this.slots.get(holderKey(kind, id)) || {};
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
}

export default MemoryRepository;
