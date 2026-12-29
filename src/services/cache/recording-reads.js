/**
 * Wrappers that record what rendering reads (see dependencies.js), so that templates, helpers,
 * selections and menus need no changes: the repository and the page tree cache are the only
 * content sources of rendering. Outside a recording they behave like what they wrap.
 */
import { record, withoutRecording, tagOf, TREE, ANY_ITEM, ANY_PAGE } from './dependencies.js';

const pageTags = pages => pages.filter(Boolean).map(page => tagOf.page(page.id));

/**
 * The tags of a selection: with listed ids, those ids alone, as only they can be picked; every
 * write that changes one of them tags it, and creating one changes the tree (pages) or tags it
 * (items). Otherwise the types it can pick.
 */
const selectionTags = (tagOfId, tagOfType) => ([selection, types]) => (selection && Array.isArray(selection.ids)
  ? selection.ids.map(tagOfId)
  : (types || []).map(tagOfType));

/** The tags of each recorded read, from its arguments and its result. */
const READS = {
  getPage: ([id]) => [tagOf.page(id)],
  hasPage: ([id]) => [tagOf.page(id)],
  rootPage: (args, page) => [TREE, ...pageTags([page])],
  childrenOf: ([id], pages) => [TREE, tagOf.page(id), ...pageTags(pages || [])],
  resolvePath: (args, page) => [TREE, ...pageTags([page])],
  resolveNearest: (args, result) => [TREE, ...pageTags([result && result.page])],
  listPages: () => [TREE, ANY_PAGE],
  // An embedded item is read below its holder, whose tag covers it; its own tag does no harm
  getItem: ([id]) => [tagOf.item(id)],
  holderOf: ([id]) => [tagOf.item(id)],
  slotsOf: ([kind, id]) => [kind === 'page' ? tagOf.page(id) : tagOf.item(id)],
  listItems: () => [ANY_ITEM],
  selectItems: selectionTags(tagOf.item, tagOf.items),
  selectPages: selectionTags(tagOf.page, tagOf.pages),
  getShared: ([name, locale]) => [tagOf.shared(name, locale)]
};

/**
 * A repository whose reads add their tags to the current recording. Writes and other methods are
 * passed through unchanged.
 * @param {Object} repository
 * @returns {Object}
 */
export function recordingReads(repository) {
  return new Proxy(repository, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') {
        return value;
      }
      if (!Object.hasOwn(READS, property)) {
        return value.bind(target);
      }
      return async (...args) => {
        const result = await value.apply(target, args);
        record(...READS[property](args, result));
        return result;
      };
    }
  });
}

/**
 * A menu tree whose reads add their tags: the children a menu lists (nav:<parent>), the pages
 * on the line of the current page and the pages a list menu names (navpage:<id>), the translation
 * group a languages menu lists (group:<original id>, and navpage:<id> of its pages), and pages
 * found by path (tree). Reads what menus.js reads of a MenuTree.
 * @param {import('../templates/menus.js').MenuTree} tree
 */
export function recordingTree(tree) {
  const originalOf = (page, id) => (page && typeof page.translationOf === 'string' ? page.translationOf : id);
  return {
    get root() {
      if (tree.root) {
        record(tagOf.navPage(tree.root.id));
      }
      return tree.root;
    },
    paths: tree.paths,
    byId: {
      get: id => {
        record(tagOf.navPage(id));
        return tree.byId.get(id);
      },
      has: id => tree.byId.has(id)
    },
    byPath: {
      get: path => {
        record(TREE);
        return tree.byPath.get(path);
      },
      has: path => tree.byPath.has(path)
    },
    lineOf: id => {
      const line = tree.lineOf(id);
      record(TREE, tagOf.navPage(id), ...line.map(page => tagOf.navPage(page.id)));
      return line;
    },
    childrenOf: id => {
      record(tagOf.nav(id));
      return tree.childrenOf(id);
    },
    visibleChildren: id => {
      record(tagOf.nav(id));
      return tree.visibleChildren(id);
    },
    groupOf: id => {
      const group = tree.groupOf(id);
      record(tagOf.group(originalOf(tree.byId.get(id), id)), ...group.map(page => tagOf.navPage(page.id)));
      return group;
    },
    localeOf: id => {
      record(TREE);
      return tree.localeOf(id);
    }
  };
}

/**
 * A page tree cache whose trees record what menus read of them. The tree itself is read outside
 * the recording, as one rebuild can serve several requests.
 * @param {{ tree: function(Array<string>): Promise<Object>, invalidate: function(): void }} cache
 */
export function recordingPageTreeCache(cache) {
  return {
    tree: async valuePaths => recordingTree(await withoutRecording(() => cache.tree(valuePaths))),
    invalidate: () => cache.invalidate()
  };
}
