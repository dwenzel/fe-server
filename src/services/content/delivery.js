/**
 * Delivery of content: the item tree of a page or item, with references and selections resolved.
 *
 * A delivered page or item carries its slots as complete items, in the order of the slot, each with
 * its own slots resolved in the same way. A reference is delivered as the item it refers to.
 *
 * A selection stays in the data as stored; what it picks is delivered next to the data under
 * `selected.<property>` as { total, entries }. Picked items are delivered with their own tree;
 * picked pages are delivered as summaries with their path and without slots.
 *
 * An item that is picked by a selection while it is already being delivered further up the tree
 * (a list that picks itself, for example) is delivered without its slots and selections.
 *
 * Selections delivered as part of a page know that page as their holder: { id, locale }, the
 * locale being the page's effective locale. A selection of pages leaves the holder out and keeps to
 * its locale. An item delivered on its own, by id, has no holder.
 */
export class ContentDelivery {
  /**
   * @param {import('../types/type-registry.js').TypeRegistry} typeRegistry
   * @param {import('./content-store.js').ContentStore} contentStore
   * @param {import('./selections.js').SelectionResolver} selectionResolver
   */
  constructor(typeRegistry, contentStore, selectionResolver) {
    this.typeRegistry = typeRegistry;
    this.contentStore = contentStore;
    this.selectionResolver = selectionResolver;
  }

  /**
   * A page with its item tree and selections resolved.
   * @param {Object} page - the page as delivered by PagesMiddleware.getDeliveredPage, with its effective locale
   */
  async page(page) {
    if (!page) {
      return page;
    }
    const holder = page.locale === undefined ? { id: page.id } : { id: page.id, locale: page.locale };
    const delivered = { ...page, slots: await this.slots('page', page.id, [], holder) };
    const selected = await this.selected('page', page.type === undefined ? 'default' : page.type, page.data, [], holder);
    if (selected) {
      delivered.selected = selected;
    }
    return delivered;
  }

  /**
   * An item by id with its item tree and selections resolved, or null.
   * @param {Object} [holder] - the page the item is delivered in; none for an item on its own
   */
  async item(id, path = [], holder = undefined) {
    const stored = await this.contentStore.repository.getItem(id);
    if (!stored) {
      return null;
    }
    const delivered = { ...stored };
    if (path.includes(id)) {
      return delivered;
    }
    const inner = [...path, id];
    delivered.slots = await this.slots('item', id, inner, holder);
    const selected = await this.selected('item', stored.type, stored.data, inner, holder);
    if (selected) {
      delivered.selected = selected;
    }
    return delivered;
  }

  async slots(kind, id, path, holder) {
    const slots = await this.contentStore.repository.slotsOf(kind, id);
    const delivered = {};
    for (const [name, entries] of Object.entries(slots)) {
      const items = await Promise.all(entries.map(entry => this.item(entry.item || entry.ref, path, holder)));
      delivered[name] = items.filter(Boolean);
    }
    return delivered;
  }

  /**
   * What the selections in the data of a page or item pick, by property; undefined if it holds none.
   */
  async selected(kind, typeName, data, path, holder) {
    const type = this.typeRegistry.get(kind, typeName);
    if (!type || !type.selections || !type.selections.length || !data) {
      return undefined;
    }
    const selected = {};
    for (const property of type.selections) {
      const selection = data[property];
      if (!selection || typeof selection !== 'object') {
        continue;
      }
      const result = await this.selectionResolver.resolve(selection, holder);
      selected[property] = {
        total: result.total,
        entries: selection.pick === 'pages'
          ? result.entries
          : (await Promise.all(result.entries.map(entry => this.item(entry.id, path, holder)))).filter(Boolean)
      };
    }
    return Object.keys(selected).length ? selected : undefined;
  }
}

export default ContentDelivery;
