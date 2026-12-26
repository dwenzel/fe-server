/**
 * What a content write changed, as tags of cached pages to remove (see dependencies.js).
 *
 * - A page created or removed, or a changed parent, address segment, root flag or locale: the
 *   tree; that removes every page, as addresses, menus and the locale of the pages below may
 *   change anywhere.
 * - A change of anything menus show of a page (its navigation, name, title, type, or a value the
 *   set's menus put into their entries): the page, the pages that show its content, and the
 *   menus and lines that show it.
 * - A changed translationOf: the languages menus of the translation group the page leaves and of
 *   the one it joins.
 * - Any other change of a page: the page and the pages that show its content (by id, or through a
 *   selection of its type).
 * - An independent item: the item, and selections of its type, old and new.
 * - A shared document: that document in that locale.
 * - Clearing the content: everything.
 */
import { isDeepStrictEqual } from 'node:util';
import { leanPage } from '../templates/page-tree-cache.js';
import { tagOf, ANY_ITEM, ANY_PAGE } from './dependencies.js';

/** Fields of a page whose change moves it in the tree or changes the pages below it. */
const TREE_FIELDS = ['parent', 'slug', 'isRoot', 'locale'];

const EVERYTHING = { all: true, tags: [] };

/** The id of the original of a page's translation group: the page it translates, or itself. */
const originalOf = page => (typeof page.translationOf === 'string' ? page.translationOf : page.id);

const typeOf = record => (record && record.type !== undefined ? record.type : 'default');

/**
 * @param {{ method: string, args: Array<*>, before?: Object|null }} change - see change-notifying-repository.js
 * @param {Object} [options]
 * @param {Array<string>} [options.valuePaths] - the paths the active set's menus put into their entries
 * @returns {{ all: boolean, tags: Array<string> }} all: every page is removed
 */
export function tagsOfChange({ method, args, before }, { valuePaths = [] } = {}) {
  switch (method) {
    case 'replacePage':
      return tagsOfPageWrite(before, args[0], valuePaths);
    case 'replaceIndependentItem':
      return itemTags(args[0].item.id, [before, args[0].item]);
    case 'removeIndependentItem':
      return itemTags(args[0], [before]);
    case 'putShared':
    case 'removeShared':
      return { all: false, tags: [tagOf.shared(args[0], args[1])] };
    default:
      // removePage, clear, and any write not known here
      return EVERYTHING;
  }
}

function tagsOfPageWrite(before, after, valuePaths) {
  if (!before || TREE_FIELDS.some(field => !isDeepStrictEqual(before[field], after[field]))) {
    return EVERYTHING;
  }
  const tags = new Set([tagOf.page(after.id), tagOf.pages(typeOf(before)), tagOf.pages(typeOf(after)), ANY_PAGE]);
  if (!isDeepStrictEqual(before.translationOf, after.translationOf)) {
    tags.add(tagOf.group(originalOf(before)));
    tags.add(tagOf.group(originalOf(after)));
  }
  if (!isDeepStrictEqual(leanPage(before, valuePaths), leanPage(after, valuePaths))) {
    tags.add(tagOf.navPage(after.id));
    if (after.parent !== undefined && after.parent !== null) {
      tags.add(tagOf.nav(after.parent));
    }
  }
  return { all: false, tags: [...tags] };
}

function itemTags(id, versions) {
  const tags = new Set([tagOf.item(id), ANY_ITEM]);
  for (const version of versions) {
    if (version) {
      tags.add(tagOf.items(typeOf(version)));
    }
  }
  return { all: false, tags: [...tags] };
}
