/**
 * Content repository: the one place pages and items are read and written.
 *
 * Every operation is asynchronous, so that an implementation can use a database that answers
 * asynchronously. Callers never see how content is stored; selections are passed in the
 * engine-neutral form of the content model and translated by each implementation.
 *
 * Stored forms:
 *   page document  the page as submitted, without slots
 *   item record    { id, type, data, name? }, without slots
 *   slot entries   { slotName: [{ item: id } | { ref: id }] }; `item` names an embedded item,
 *                  `ref` an independent item
 *   holder         { kind: 'page'|'item', id } of an embedded item
 *
 * A slots plan, as produced by ContentStore, describes the item tree that replaces what a
 * holder held: { slots, embedded: [{ item, slots, holder }] }.
 *
 * A shared document is a JSON object stored under a name and, optionally, a locale; null stands
 * for the document without locale.
 *
 * Implementations: MemoryRepository.
 */

/**
 * The type under which a redirect page is selected. A redirect page has no type of its own, and no
 * type definition can have this name, so page selections by type never pick it; a selection that
 * names pages by id passes this name among its types to pick named redirect pages too.
 */
export const REDIRECT_PAGE_TYPE = '#redirect';

/** The type under which a page is selected: its own, `default` without one, see REDIRECT_PAGE_TYPE. */
export function selectionTypeOf(page) {
  if (page.redirect !== undefined) {
    return REDIRECT_PAGE_TYPE;
  }
  return page.type === undefined ? 'default' : page.type;
}

export class ContentRepository {
  /* Pages ------------------------------------------------------------------------------------- */

  /** @returns {Promise<Object|null>} the page document */
  async getPage(id) { throw notImplemented('getPage', id); }

  /** @returns {Promise<boolean>} */
  async hasPage(id) { throw notImplemented('hasPage', id); }

  /** @returns {Promise<Array<Object>>} all page documents */
  async listPages() { throw notImplemented('listPages'); }

  /** @returns {Promise<Object|null>} the root page document */
  async rootPage() { throw notImplemented('rootPage'); }

  /** @returns {Promise<Array<Object>>} the page documents whose parent is the given page */
  async childrenOf(id) { throw notImplemented('childrenOf', id); }

  /**
   * Resolves a path from the root page by slugs.
   * @param {Array<string>} segments - slugs below the root, e.g. ['en', 'news']
   * @returns {Promise<Object|null>} the page document
   */
  async resolvePath(segments) { throw notImplemented('resolvePath', segments); }

  /**
   * Resolves a path from the root page as far as it matches.
   * @param {Array<string>} segments - slugs below the root, e.g. ['en', 'missing']
   * @returns {Promise<{page: Object|null, complete: boolean, matched: number}>} the deepest page
   *   matched (null without a root page), whether every segment matched, and how many did
   */
  async resolveNearest(segments) { throw notImplemented('resolveNearest', segments); }


  /**
   * Replaces a page document and, if a plan is given, its item tree, in one step.
   * @param {Object} page - the page document, without slots
   * @param {Object|null} slotsPlan
   * @param {{ publishedAt: string, fingerprint: string }|null} [publication] - recorded with the page
   */
  async replacePage(page, slotsPlan, publication) { throw notImplemented('replacePage', page, slotsPlan, publication); }

  /** Removes a page document with its embedded items. @returns {Promise<boolean>} whether it was stored */
  async removePage(id) { throw notImplemented('removePage', id); }

  /* Items ------------------------------------------------------------------------------------- */

  /** @returns {Promise<Object|null>} the item record, embedded or independent */
  async getItem(id) { throw notImplemented('getItem', id); }

  /** @returns {Promise<Object|null>} the holder of an embedded item, null for an independent or unknown item */
  async holderOf(id) { throw notImplemented('holderOf', id); }

  /** @returns {Promise<Object>} the slot entries of a page or item */
  async slotsOf(kind, id) { throw notImplemented('slotsOf', kind, id); }

  /** @returns {Promise<Array<Object>>} item records, all or only the independent ones */
  async listItems({ independentOnly = false } = {}) { throw notImplemented('listItems', independentOnly); }

  /**
   * Stores an independent item and replaces its item tree, in one step.
   * @param {Object} plan - { item, slots, embedded }
   * @param {{ publishedAt: string, fingerprint: string }|null} [publication] - recorded with the item
   */
  async replaceIndependentItem(plan, publication) { throw notImplemented('replaceIndependentItem', plan, publication); }

  /**
   * Removes an independent item with its embedded items and every reference to it.
   * @returns {Promise<{ removed: boolean, conflict?: { holder } }>} a conflict names the holder of an embedded item
   */
  async removeIndependentItem(id) { throw notImplemented('removeIndependentItem', id); }

  /* Selections -------------------------------------------------------------------------------- */

  /**
   * Picks independent items.
   * @param {Object} selection - a valid selection of items
   * @param {Array<string>} types - the selected type and the types derived from it
   * @param {Object<string, string>} [plainKinds] - for some filtered or ordered properties, the kind of
   *   plain value (string, number, boolean) that every picked type declares; a hint that must not change the result
   * @returns {Promise<{ total: number, entries: Array<Object> }>} item records
   */
  async selectItems(selection, types, plainKinds) { throw notImplemented('selectItems', selection, types, plainKinds); }

  /**
   * Picks pages; `selection.below` limits them to the pages below a page. Both options act before
   * the total, the limit and the offset are computed.
   * @param {Object} selection - a valid selection of pages
   * @param {Array<string>} types - the selected types and the types derived from them; a page without type is of type default
   * @param {Object<string, string>} [plainKinds] - as for selectItems
   * @param {Object} [options]
   * @param {string} [options.exclude] - id of a page not to pick (the page holding the selection)
   * @param {string} [options.locale] - pick only pages with this effective locale (own or inherited)
   * @returns {Promise<{ total: number, entries: Array<Object> }>} page documents
   */
  async selectPages(selection, types, plainKinds, options) { throw notImplemented('selectPages', selection, types, plainKinds, options); }

  /* Shared documents -------------------------------------------------------------------------- */

  /** @returns {Promise<Object|null>} the document stored under exactly this name and locale */
  async getShared(name, locale) { throw notImplemented('getShared', name, locale); }

  /**
   * Stores a document under a name and locale, replacing what was stored there.
   * @param {string} name
   * @param {string|null} locale
   * @param {Object} document
   * @returns {Promise<boolean>} whether nothing was stored there before
   */
  async putShared(name, locale, document) { throw notImplemented('putShared', name, locale, document); }

  /** @returns {Promise<boolean>} whether a document was stored under this name and locale */
  async removeShared(name, locale) { throw notImplemented('removeShared', name, locale); }

  /** @returns {Promise<Array<{ name: string, locale?: string }>>} what is stored, by name and locale */
  async listShared() { throw notImplemented('listShared'); }

  /* Publication status ------------------------------------------------------------------------ */

  /**
   * Every stored page and independent item with the time and fingerprint of its last publication;
   * both are null for content stored without them. Pages first, each kind in the order first stored.
   * @returns {Promise<{ pages: Array<{ id, publishedAt, fingerprint }>, items: Array<{ id, publishedAt, fingerprint }> }>}
   */
  async listPublications() { throw notImplemented('listPublications'); }

  /* Housekeeping ------------------------------------------------------------------------------ */

  /** Removes all content. */
  async clear() { throw notImplemented('clear'); }
}

function notImplemented(operation) {
  return new Error(`${operation} is not implemented by this repository`);
}

export default ContentRepository;
