/**
 * What a rendered page depends on, recorded while it is rendered (see page-cache.js).
 *
 * The page cache middleware starts a recording for a cacheable request; reads of the repository
 * and the page tree made while the request is handled add tags to it (see recording-reads.js).
 * Reads outside a recording, such as those of the backend API, add nothing.
 *
 * Tags:
 *   page:<id>              the content of a page
 *   item:<id>              an independent item (or an embedded one, read below it)
 *   items:<type>           a selection that can pick items of that type; items:* any item
 *   pages:<type>           a selection that can pick pages of that type; pages:* any page
 *   nav:<id>               a menu that lists the children of that page
 *   navpage:<id>           a menu entry or breadcrumb that shows that page, or the page's line
 *   group:<id>             a languages menu of the translation group of that original page
 *   shared:<name>:<locale> a shared document; the locale is empty for the document without one
 *   tree                   the shape of the page tree, read by every page to resolve its address
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export const TREE = 'tree';
export const ANY_ITEM = 'items:*';
export const ANY_PAGE = 'pages:*';

export const tagOf = {
  page: id => `page:${id}`,
  item: id => `item:${id}`,
  items: type => `items:${type}`,
  pages: type => `pages:${type}`,
  nav: id => `nav:${id}`,
  navPage: id => `navpage:${id}`,
  group: id => `group:${id}`,
  shared: (name, locale) => `shared:${name}:${locale ?? ''}`
};

/**
 * Runs work in a new recording.
 * @param {function(): *} work
 * @param {Set<string>} [tags] - the set to add to; a new one by default
 * @returns {{ tags: Set<string>, result: * }} the tags work and everything it starts add, as they come
 */
export function recording(work, tags = new Set()) {
  const result = storage.run(tags, work);
  return { tags, result };
}

/** Adds tags to the current recording; nothing outside one. */
export function record(...tags) {
  const current = storage.getStore();
  if (current) {
    for (const tag of tags) {
      current.add(tag);
    }
  }
}

/** Whether a recording is active. */
export function isRecording() {
  return storage.getStore() !== undefined;
}

/** Runs work outside any recording, e.g. a shared rebuild that serves several requests. */
export function withoutRecording(work) {
  return storage.exit(work);
}
